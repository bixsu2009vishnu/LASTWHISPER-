import crypto from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { MAPS, resolveCircleCollisions2D, segmentIntersectsAABB2D } from '../shared/maps.ts';
import type {
  ChatMessage,
  CreatureState,
  GameMode,
  HunterState,
  MapId,
  MatchObjectiveState,
  MatchPlayerState,
  MatchStateSnapshot,
  TeamState,
} from '../shared/types.ts';
import { checkRateLimit, getPublicProfileById, verifySessionToken } from './auth.ts';
import { db, logSecurityEvent } from './db.ts';
import { consumeMatchConsumable, settleMatchRewards } from './economy.ts';

interface ClientConn {
  ws: WebSocket;
  userId: string;
  username: string;
  role: 'owner' | 'player';
  teamId: string | null;
  matchId: string | null;
  ip: string | null;
}

interface InternalMatch {
  id: string;
  mapId: MapId;
  mode: GameMode;
  status: 'loading' | 'active' | 'ended';
  startedAt: number;
  endsAt: number;
  lastTickAt: number;
  powerRestored: boolean;
  extractionUnlocked: boolean;
  winner: 'survivors' | 'hunter' | 'timeout' | null;
  lastEventText: string | null;
  players: Map<string, MatchPlayerState>;
  objectives: MatchObjectiveState[];
  hunter: HunterState;
  creatures: CreatureState[];
  hunterPatrolIdx: number;
  hunterAttackCooldownUntil: number;
  hunterTargetLostAt: number;
  lastSoundAlert: { x: number; z: number; time: number } | null;
  disconnectTimers: Map<string, number>;
  lastMoveCheck: Map<string, { x: number; z: number; time: number }>;
  settled: boolean;
}

const MAX_SURVIVORS_PER_TEAM = 6;
const SURVIVOR_RADIUS = 0.45;
const HUNTER_RADIUS = 0.55;
const MAX_SPRINT_SPEED = 7.6; // m/s server cap
const RECONNECT_GRACE_MS = 45000;
const ANTI_HUNTER_DURATION_MS = 60000; // ~1 minute as specified

const clientsByUser = new Map<string, ClientConn>();
const teams = new Map<string, TeamState>();
const teamByCode = new Map<string, string>();
const matches = new Map<string, InternalMatch>();
const matchByUser = new Map<string, string>();
const matchmakingQueue: Array<{ teamId: string; mapId: MapId; mode: GameMode; queuedAt: number }> = [];

function sendToUser(userId: string, payload: unknown): void {
  const conn = clientsByUser.get(userId);
  if (conn && conn.ws.readyState === WebSocket.OPEN) {
    conn.ws.send(JSON.stringify(payload));
  }
}

function broadcastTeam(teamId: string, payload: unknown): void {
  const team = teams.get(teamId);
  if (!team) return;
  for (const m of team.members) {
    sendToUser(m.userId, payload);
  }
}

function broadcastMatch(match: InternalMatch, payload: unknown): void {
  for (const p of match.players.values()) {
    if (p.connected) {
      sendToUser(p.userId, payload);
    }
  }
}

function hasLineOfSight(
  mapId: MapId,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  unlockedDoorObjectives: Set<string>
): boolean {
  const map = MAPS[mapId];
  for (const c of map.colliders) {
    if (c.kind === 'door' && c.lockedByObjectiveId && unlockedDoorObjectives.has(c.lockedByObjectiveId)) {
      continue;
    }
    // Low props (waist height <= 1.4m) don't fully block tall eye-level sightlines
    if (c.h <= 1.45) continue;
    if (segmentIntersectsAABB2D(x1, z1, x2, z2, c)) {
      return false;
    }
  }
  return true;
}

function getUnlockedDoorObjectiveIds(objectives: MatchObjectiveState[]): Set<string> {
  const set = new Set<string>();
  for (const o of objectives) {
    if (o.completed) set.add(o.id);
  }
  return set;
}

function serializeMatch(match: InternalMatch): MatchStateSnapshot {
  const now = Date.now();
  const remainingSec = Math.max(0, Math.ceil((match.endsAt - now) / 1000));
  return {
    matchId: match.id,
    mapId: match.mapId,
    mode: match.mode,
    status: match.status,
    startedAt: match.startedAt,
    remainingSec,
    powerRestored: match.powerRestored,
    extractionUnlocked: match.extractionUnlocked,
    antiHunterUnlockedAtTaskCount: 2,
    players: Array.from(match.players.values()),
    objectives: match.objectives,
    hunter: match.hunter,
    creatures: match.creatures,
    winner: match.winner,
    lastEventText: match.lastEventText,
  };
}

function createTeamForUser(userId: string): TeamState {
  const profile = getPublicProfileById(userId);
  const teamId = `team_${crypto.randomUUID().slice(0, 8)}`;
  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  const team: TeamState = {
    teamId,
    code,
    leaderId: userId,
    mapId: 'forest_night',
    mode: 'casual',
    inQueue: false,
    queueStartedAt: null,
    members: [
      {
        userId,
        username: profile?.username || 'Survivor',
        skinId: profile?.selectedSkin || 'skin_scout',
        ready: false,
        isLeader: true,
        voiceMuted: true,
        speaking: false,
      },
    ],
  };
  teams.set(teamId, team);
  teamByCode.set(code, teamId);
  const conn = clientsByUser.get(userId);
  if (conn) conn.teamId = teamId;
  return team;
}

function removeUserFromTeam(userId: string): void {
  const conn = clientsByUser.get(userId);
  const teamId = conn?.teamId;
  if (!teamId) return;
  const team = teams.get(teamId);
  if (!team) {
    if (conn) conn.teamId = null;
    return;
  }

  team.members = team.members.filter((m) => m.userId !== userId);
  if (conn) conn.teamId = null;

  if (team.members.length === 0) {
    teams.delete(teamId);
    teamByCode.delete(team.code);
    return;
  }

  if (team.leaderId === userId) {
    team.leaderId = team.members[0].userId;
    team.members = team.members.map((m, idx) => ({ ...m, isLeader: idx === 0 }));
  }

  broadcastTeam(teamId, { type: 'team:state', team });
}

function isBlocked(userId: string, otherUserId: string): boolean {
  const row = db
    .prepare(`SELECT 1 AS b FROM blocks WHERE (user_id = ? AND blocked_user_id = ?) OR (user_id = ? AND blocked_user_id = ?)`)
    .get(userId, otherUserId, otherUserId, userId) as { b?: number } | undefined;
  return Boolean(row?.b);
}

function startMatchFromTeam(team: TeamState): void {
  const map = MAPS[team.mapId];
  const matchId = `match_${crypto.randomUUID().slice(0, 10)}`;
  const now = Date.now();

  const players = new Map<string, MatchPlayerState>();
  team.members.forEach((member, idx) => {
    const profile = getPublicProfileById(member.userId);
    const invRows = db
      .prepare(`SELECT item_id, quantity FROM inventory_items WHERE user_id = ?`)
      .all(member.userId) as Array<{ item_id: string; quantity: number }>;
    const invMap = new Map(invRows.map((r) => [r.item_id, r.quantity]));
    const spawn = map.survivorSpawns[idx % map.survivorSpawns.length];

    const upgrade = profile?.selectedWeaponUpgrade || 'upg_standard_cell';
    const flashbangCharges = Math.min(3, Math.max(1, invMap.get('item_flashbang') ?? 1));
    const stunAmmo = Math.min(5, Math.max(2, invMap.get('item_stun_ammo') ?? 2));

    players.set(member.userId, {
      userId: member.userId,
      username: member.username,
      skinId: profile?.selectedSkin || member.skinId,
      weaponUpgradeId: upgrade,
      x: spawn.x,
      y: 0,
      z: spawn.z,
      yaw: 0,
      pitch: 0,
      health: 100,
      maxHealth: 100,
      stamina: 100,
      flashlightOn: true,
      flashlightBattery: 100,
      crouching: false,
      sprinting: false,
      eliminated: false,
      spectatingTargetId: null,
      connected: true,
      flashbangCooldownUntil: 0,
      stunCooldownUntil: 0,
      flashbangCharges,
      stunAmmo,
      antiHunterUnlocked: false,
      antiHunterActiveUntil: 0,
      antiHunterCooldownUntil: 0,
      antiHunterUsedCount: 0,
      objectivesDone: 0,
    });

    const conn = clientsByUser.get(member.userId);
    if (conn) conn.matchId = matchId;
    matchByUser.set(member.userId, matchId);
  });

  const objectives: MatchObjectiveState[] = map.objectives.map((o) => ({
    id: o.id,
    title: o.title,
    kind: o.kind,
    x: o.x,
    y: o.y,
    z: o.z,
    completed: false,
    progress: 0,
    requiresObjectiveId: o.requiresObjectiveId,
  }));

  const creatures: CreatureState[] = map.creatures.map((c) => ({
    id: c.id,
    species: c.species,
    x: c.x,
    y: c.y,
    z: c.z,
    yaw: 0,
    alerted: false,
  }));

  const match: InternalMatch = {
    id: matchId,
    mapId: team.mapId,
    mode: team.mode,
    status: 'active',
    startedAt: now,
    endsAt: now + map.durationSec * 1000,
    lastTickAt: now,
    powerRestored: false,
    extractionUnlocked: false,
    winner: null,
    lastEventText: `Entered ${map.name}. Complete objectives and survive the Hunter.`,
    players,
    objectives,
    hunter: {
      x: map.hunterSpawn.x,
      y: 0,
      z: map.hunterSpawn.z,
      yaw: 0,
      state: 'PATROL',
      targetUserId: null,
      stunnedUntil: 0,
      banishedUntil: 0,
      lastAlertPos: null,
    },
    creatures,
    hunterPatrolIdx: 0,
    hunterAttackCooldownUntil: 0,
    hunterTargetLostAt: 0,
    lastSoundAlert: null,
    disconnectTimers: new Map(),
    lastMoveCheck: new Map(),
    settled: false,
  };

  matches.set(matchId, match);
  team.inQueue = false;
  team.queueStartedAt = null;
  team.members = team.members.map((m) => ({ ...m, ready: false }));

  broadcastTeam(team.teamId, { type: 'team:state', team });
  broadcastMatch(match, { type: 'match:started', snapshot: serializeMatch(match) });
}

function finalizeMatch(match: InternalMatch, winner: 'survivors' | 'hunter' | 'timeout'): void {
  if (match.settled) return;
  match.settled = true;
  match.status = 'ended';
  match.winner = winner;

  const durationSec = Math.max(1, Math.round((Date.now() - match.startedAt) / 1000));
  const participants = Array.from(match.players.values()).map((p) => ({
    userId: p.userId,
    survived: !p.eliminated && winner === 'survivors',
    objectivesDone: p.objectivesDone,
    eliminated: p.eliminated,
  }));

  settleMatchRewards({
    matchId: match.id,
    mapId: match.mapId,
    mode: match.mode,
    winner,
    durationSec,
    participants,
  });

  const snapshot = serializeMatch(match);
  broadcastMatch(match, { type: 'match:ended', snapshot });

  // Clean up match associations after short grace
  setTimeout(() => {
    for (const p of match.players.values()) {
      matchByUser.delete(p.userId);
      const conn = clientsByUser.get(p.userId);
      if (conn && conn.matchId === match.id) conn.matchId = null;
    }
    matches.delete(match.id);
  }, 5000);
}

function stepMatch(match: InternalMatch, dt: number, now: number): void {
  if (match.status !== 'active') return;

  const map = MAPS[match.mapId];
  const unlockedDoors = getUnlockedDoorObjectiveIds(match.objectives);

  if (now >= match.endsAt) {
    match.lastEventText = 'Time expired. The darkness claims the sector.';
    finalizeMatch(match, 'timeout');
    return;
  }

  const alivePlayers = Array.from(match.players.values()).filter((p) => !p.eliminated);
  if (alivePlayers.length === 0) {
    match.lastEventText = 'All survivors have fallen.';
    finalizeMatch(match, 'hunter');
    return;
  }

  // Update player batteries, stamina, and extraction check
  let extractedCount = 0;
  for (const p of alivePlayers) {
    const batteryDrainMultiplier = p.weaponUpgradeId === 'upg_high_cap_battery' ? 0.65 : 1.0;
    if (p.flashlightOn) {
      p.flashlightBattery = Math.max(0, p.flashlightBattery - dt * 0.7 * batteryDrainMultiplier);
      if (p.flashlightBattery <= 0) p.flashlightOn = false;
    } else {
      p.flashlightBattery = Math.min(100, p.flashlightBattery + dt * 2.2);
    }

    if (p.sprinting && !p.crouching) {
      p.stamina = Math.max(0, p.stamina - dt * 16);
      if (p.stamina <= 0) p.sprinting = false;
    } else {
      p.stamina = Math.min(100, p.stamina + dt * 13);
    }

    if (match.extractionUnlocked) {
      const dx = p.x - map.extractionPoint.x;
      const dz = p.z - map.extractionPoint.z;
      if (Math.hypot(dx, dz) <= map.extractionPoint.radius) {
        extractedCount += 1;
      }
    }
  }

  if (match.extractionUnlocked && extractedCount > 0 && extractedCount === alivePlayers.length) {
    match.lastEventText = 'All surviving teammates reached extraction!';
    finalizeMatch(match, 'survivors');
    return;
  }

  // Update environmental creatures & creature sound alerts
  for (const c of match.creatures) {
    const def = map.creatures.find((d) => d.id === c.id);
    if (!def) continue;
    const t = now * 0.001 + def.x;
    const speed = c.species === 'bat' ? 2.2 : c.species === 'factory_rat' ? 1.8 : 1.3;
    const targetX = def.x + Math.cos(t * 0.6) * (def.patrolRadius * 0.65);
    const targetZ = def.z + Math.sin(t * 0.5) * (def.patrolRadius * 0.65);
    const dx = targetX - c.x;
    const dz = targetZ - c.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.1) {
      c.x += (dx / dist) * Math.min(dist, speed * dt);
      c.z += (dz / dist) * Math.min(dist, speed * dt);
      c.yaw = Math.atan2(dx, dz);
    }

    c.alerted = false;
    for (const p of alivePlayers) {
      const pd = Math.hypot(p.x - c.x, p.z - c.z);
      if (pd < (p.sprinting ? 8 : 4.5)) {
        c.alerted = true;
        if (!match.lastSoundAlert || now - match.lastSoundAlert.time > 2500) {
          match.lastSoundAlert = { x: p.x, z: p.z, time: now };
        }
      }
    }
  }

  // Update AI Hunter
  const h = match.hunter;
  if (now < h.stunnedUntil) {
    h.state = 'STUNNED';
    return;
  }
  if (now < h.banishedUntil) {
    h.state = 'RECOVERING';
    // Move back toward hunter spawn while banished
    const dx = map.hunterSpawn.x - h.x;
    const dz = map.hunterSpawn.z - h.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 1) {
      h.x += (dx / dist) * 6.5 * dt;
      h.z += (dz / dist) * 6.5 * dt;
      h.yaw = Math.atan2(dx, dz);
    }
    return;
  }

  // Detect nearest visible survivor (NEVER through walls!)
  let visibleTarget: MatchPlayerState | null = null;
  let visibleDist = Infinity;
  for (const p of alivePlayers) {
    const dist = Math.hypot(p.x - h.x, p.z - h.z);
    const detectRange = p.flashlightOn ? 20 : p.crouching ? 9 : 14;
    if (dist <= detectRange && hasLineOfSight(match.mapId, h.x, h.z, p.x, p.z, unlockedDoors)) {
      if (dist < visibleDist) {
        visibleDist = dist;
        visibleTarget = p;
      }
    }
  }

  let moveGoal: { x: number; z: number } | null = null;
  let hunterSpeed = 3.2;

  if (visibleTarget) {
    h.state = visibleDist <= 2.1 ? 'ATTACK' : 'CHASE';
    h.targetUserId = visibleTarget.userId;
    h.lastAlertPos = { x: visibleTarget.x, z: visibleTarget.z };
    match.hunterTargetLostAt = now;
    moveGoal = { x: visibleTarget.x, z: visibleTarget.z };
    hunterSpeed = match.mode === 'ranked' ? 5.3 : 4.7;

    if (visibleDist <= 2.1 && now >= match.hunterAttackCooldownUntil) {
      match.hunterAttackCooldownUntil = now + 2200;
      const damage = match.mode === 'ranked' ? 38 : 30;
      visibleTarget.health = Math.max(0, visibleTarget.health - damage);
      match.lastEventText = `${visibleTarget.username} was struck by the Hunter!`;
      if (visibleTarget.health <= 0) {
        visibleTarget.eliminated = true;
        visibleTarget.flashlightOn = false;
        const firstAlive = Array.from(match.players.values()).find((sp) => !sp.eliminated);
        visibleTarget.spectatingTargetId = firstAlive?.userId ?? null;
        match.lastEventText = `${visibleTarget.username} has been eliminated and entered Spectator Mode.`;
      }
    }
  } else if (match.lastSoundAlert && now - match.lastSoundAlert.time < 9000) {
    h.state = 'INVESTIGATE_SOUND';
    h.targetUserId = null;
    h.lastAlertPos = { x: match.lastSoundAlert.x, z: match.lastSoundAlert.z };
    moveGoal = h.lastAlertPos;
    hunterSpeed = 3.9;
    if (Math.hypot(moveGoal.x - h.x, moveGoal.z - h.z) < 1.5) {
      h.state = 'SEARCH';
      match.lastSoundAlert = null;
    }
  } else if (h.lastAlertPos && now - match.hunterTargetLostAt < 6500) {
    h.state = 'SEARCH';
    moveGoal = h.lastAlertPos;
    hunterSpeed = 3.6;
    if (Math.hypot(moveGoal.x - h.x, moveGoal.z - h.z) < 1.4) {
      h.lastAlertPos = null;
    }
  } else {
    h.state = match.hunterPatrolIdx % 2 === 0 ? 'PATROL' : 'EXPLORE';
    h.targetUserId = null;
    const wp = map.patrolWaypoints[match.hunterPatrolIdx % map.patrolWaypoints.length];
    moveGoal = wp;
    hunterSpeed = 3.0;
    if (Math.hypot(wp.x - h.x, wp.z - h.z) < 1.8) {
      match.hunterPatrolIdx = (match.hunterPatrolIdx + 1) % map.patrolWaypoints.length;
    }
  }

  if (moveGoal) {
    const dx = moveGoal.x - h.x;
    const dz = moveGoal.z - h.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.15) {
      const step = Math.min(dist, hunterSpeed * dt);
      const candX = h.x + (dx / dist) * step;
      const candZ = h.z + (dz / dist) * step;
      const resolved = resolveCircleCollisions2D(
        candX,
        candZ,
        HUNTER_RADIUS,
        map.colliders,
        map.bounds,
        unlockedDoors
      );
      // Simple obstacle avoidance steer if stuck against wall
      if (Math.hypot(resolved.x - h.x, resolved.z - h.z) < step * 0.25 && dist > 1) {
        const perpX = h.x + (-dz / dist) * step;
        const perpZ = h.z + (dx / dist) * step;
        const alt = resolveCircleCollisions2D(
          perpX,
          perpZ,
          HUNTER_RADIUS,
          map.colliders,
          map.bounds,
          unlockedDoors
        );
        h.x = alt.x;
        h.z = alt.z;
      } else {
        h.x = resolved.x;
        h.z = resolved.z;
      }
      h.yaw = Math.atan2(dx, dz);
    }
  }
}

export function attachMultiplayerServer(httpServer: import('node:http').Server): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 });

  httpServer.on('upgrade', (request: IncomingMessage, socket, head) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
    if (reqUrl.pathname !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
    let authedConn: ClientConn | null = null;
    const ip = req.socket.remoteAddress ?? null;

    const authTimeout = setTimeout(() => {
      if (!authedConn && ws.readyState === WebSocket.OPEN) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 6000);

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString('utf8'));
      } catch {
        return;
      }

      if (msg.type === 'auth') {
        const token = typeof msg.token === 'string' ? msg.token : '';
        const user = verifySessionToken(token);
        if (!user) {
          ws.send(JSON.stringify({ type: 'auth:error', error: 'Invalid or expired session.' }));
          ws.close(4003, 'Unauthorized');
          return;
        }
        clearTimeout(authTimeout);

        const prevConn = clientsByUser.get(user.id);
        if (prevConn && prevConn.ws !== ws && prevConn.ws.readyState === WebSocket.OPEN) {
          prevConn.ws.close(4000, 'Replaced by new session connection');
        }

        const existingMatchId = matchByUser.get(user.id) ?? null;
        authedConn = {
          ws,
          userId: user.id,
          username: user.username,
          role: user.role,
          teamId: prevConn?.teamId ?? null,
          matchId: existingMatchId,
          ip,
        };
        clientsByUser.set(user.id, authedConn);

        // Reconnect into active match if within grace window
        if (existingMatchId) {
          const m = matches.get(existingMatchId);
          const mp = m?.players.get(user.id);
          if (m && mp) {
            mp.connected = true;
            const timer = m.disconnectTimers.get(user.id);
            if (timer) {
              clearTimeout(timer);
              m.disconnectTimers.delete(user.id);
            }
            ws.send(JSON.stringify({ type: 'match:reconnected', snapshot: serializeMatch(m) }));
          }
        }

        if (!authedConn.teamId) {
          const team = createTeamForUser(user.id);
          ws.send(JSON.stringify({ type: 'team:state', team }));
        } else {
          const team = teams.get(authedConn.teamId);
          if (team) ws.send(JSON.stringify({ type: 'team:state', team }));
        }

        ws.send(JSON.stringify({ type: 'auth:ok', userId: user.id, username: user.username }));
        return;
      }

      if (!authedConn) {
        ws.send(JSON.stringify({ type: 'error', error: 'Authenticate first.' }));
        return;
      }

      const userId = authedConn.userId;

      // Team actions
      if (msg.type === 'team:create') {
        removeUserFromTeam(userId);
        const team = createTeamForUser(userId);
        ws.send(JSON.stringify({ type: 'team:state', team }));
        return;
      }

      if (msg.type === 'team:join') {
        const code = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
        const targetTeamId = teamByCode.get(code);
        if (!targetTeamId) {
          ws.send(JSON.stringify({ type: 'error', error: 'Team code not found.' }));
          return;
        }
        const targetTeam = teams.get(targetTeamId);
        if (!targetTeam || targetTeam.members.length >= MAX_SURVIVORS_PER_TEAM) {
          ws.send(JSON.stringify({ type: 'error', error: 'Team is full (max 6 survivors).' }));
          return;
        }
        if (isBlocked(userId, targetTeam.leaderId)) {
          ws.send(JSON.stringify({ type: 'error', error: 'Unable to join this team.' }));
          return;
        }
        removeUserFromTeam(userId);
        const profile = getPublicProfileById(userId);
        targetTeam.members.push({
          userId,
          username: authedConn.username,
          skinId: profile?.selectedSkin || 'skin_scout',
          ready: false,
          isLeader: false,
          voiceMuted: true,
          speaking: false,
        });
        authedConn.teamId = targetTeamId;
        broadcastTeam(targetTeamId, { type: 'team:state', team: targetTeam });
        return;
      }

      if (msg.type === 'team:invite') {
        if (!checkRateLimit(`invite:${userId}`, 5, 15000)) {
          ws.send(JSON.stringify({ type: 'error', error: 'Invite rate limit reached.' }));
          return;
        }
        const targetUsername = typeof msg.username === 'string' ? msg.username.trim() : '';
        const team = authedConn.teamId ? teams.get(authedConn.teamId) : null;
        if (!team) return;

        const targetConn = Array.from(clientsByUser.values()).find(
          (c) => c.username.toLowerCase() === targetUsername.toLowerCase()
        );
        if (!targetConn) {
          ws.send(JSON.stringify({ type: 'error', error: `Player "${targetUsername}" is not online in lobby.` }));
          return;
        }
        if (isBlocked(userId, targetConn.userId)) {
          ws.send(JSON.stringify({ type: 'error', error: 'Cannot invite this player.' }));
          return;
        }
        sendToUser(targetConn.userId, {
          type: 'team:invited',
          teamCode: team.code,
          fromUsername: authedConn.username,
          mapId: team.mapId,
        });
        ws.send(JSON.stringify({ type: 'notice', message: `Invitation sent to ${targetConn.username}.` }));
        return;
      }

      if (msg.type === 'team:kick') {
        const targetId = typeof msg.targetUserId === 'string' ? msg.targetUserId : '';
        const team = authedConn.teamId ? teams.get(authedConn.teamId) : null;
        if (!team) return;
        if (team.leaderId !== userId && authedConn.role !== 'owner') {
          logSecurityEvent('unauthorized_team_kick', 'WARN', userId, authedConn.ip, { targetId });
          ws.send(JSON.stringify({ type: 'error', error: 'Only team leader can remove players.' }));
          return;
        }
        if (targetId === userId) return;
        removeUserFromTeam(targetId);
        const newSolo = createTeamForUser(targetId);
        sendToUser(targetId, { type: 'team:kicked', reason: 'Removed from team by leader.' });
        sendToUser(targetId, { type: 'team:state', team: newSolo });
        return;
      }

      if (msg.type === 'team:promote') {
        const targetId = typeof msg.targetUserId === 'string' ? msg.targetUserId : '';
        const team = authedConn.teamId ? teams.get(authedConn.teamId) : null;
        if (!team || team.leaderId !== userId) return;
        if (!team.members.some((m) => m.userId === targetId)) return;
        team.leaderId = targetId;
        team.members = team.members.map((m) => ({ ...m, isLeader: m.userId === targetId }));
        broadcastTeam(team.teamId, { type: 'team:state', team });
        return;
      }

      if (msg.type === 'team:config') {
        const team = authedConn.teamId ? teams.get(authedConn.teamId) : null;
        if (!team || team.leaderId !== userId) return;
        const mapId = typeof msg.mapId === 'string' && msg.mapId in MAPS ? (msg.mapId as MapId) : team.mapId;
        const mode: GameMode = msg.mode === 'ranked' ? 'ranked' : 'casual';
        team.mapId = mapId;
        team.mode = mode;
        broadcastTeam(team.teamId, { type: 'team:state', team });
        return;
      }

      if (msg.type === 'team:ready') {
        const team = authedConn.teamId ? teams.get(authedConn.teamId) : null;
        if (!team) return;
        const ready = Boolean(msg.ready);
        team.members = team.members.map((m) => (m.userId === userId ? { ...m, ready } : m));
        broadcastTeam(team.teamId, { type: 'team:state', team });
        return;
      }

      if (msg.type === 'matchmaking:start') {
        const team = authedConn.teamId ? teams.get(authedConn.teamId) : null;
        if (!team || team.leaderId !== userId) {
          ws.send(JSON.stringify({ type: 'error', error: 'Only team leader can start matchmaking.' }));
          return;
        }
        const allReady = team.members.every((m) => m.ready);
        if (!allReady) {
          ws.send(JSON.stringify({ type: 'error', error: 'All teammates must be Ready before starting.' }));
          return;
        }
        if (team.members.length >= 2) {
          startMatchFromTeam(team);
          return;
        }
        // Solo player: enter real matchmaking queue or launch solo test deploy if requested
        if (msg.allowSoloPractice === true) {
          startMatchFromTeam(team);
          return;
        }
        team.inQueue = true;
        team.queueStartedAt = Date.now();
        matchmakingQueue.push({ teamId: team.teamId, mapId: team.mapId, mode: team.mode, queuedAt: Date.now() });
        broadcastTeam(team.teamId, { type: 'team:state', team });
        return;
      }

      if (msg.type === 'matchmaking:cancel') {
        const team = authedConn.teamId ? teams.get(authedConn.teamId) : null;
        if (!team || team.leaderId !== userId) return;
        team.inQueue = false;
        team.queueStartedAt = null;
        const idx = matchmakingQueue.findIndex((q) => q.teamId === team.teamId);
        if (idx >= 0) matchmakingQueue.splice(idx, 1);
        broadcastTeam(team.teamId, { type: 'team:state', team });
        return;
      }

      // Voice & chat signaling
      if (msg.type === 'voice:state') {
        const team = authedConn.teamId ? teams.get(authedConn.teamId) : null;
        if (!team) return;
        team.members = team.members.map((m) =>
          m.userId === userId
            ? {
                ...m,
                voiceMuted: typeof msg.muted === 'boolean' ? msg.muted : m.voiceMuted,
                speaking: typeof msg.speaking === 'boolean' ? msg.speaking : m.speaking,
              }
            : m
        );
        broadcastTeam(team.teamId, { type: 'team:state', team });
        return;
      }

      if (msg.type === 'voice:signal') {
        // Pre-match voice signaling only; restricted during active matches
        if (authedConn.matchId) return;
        const targetId = typeof msg.targetUserId === 'string' ? msg.targetUserId : '';
        if (!targetId || isBlocked(userId, targetId)) return;
        sendToUser(targetId, {
          type: 'voice:signal',
          fromUserId: userId,
          signal: msg.signal,
        });
        return;
      }

      if (msg.type === 'chat:send') {
        if (!checkRateLimit(`chat:${userId}`, 6, 8000)) {
          ws.send(JSON.stringify({ type: 'error', error: 'Chat rate limit reached. Wait a few seconds.' }));
          return;
        }
        const rawText = typeof msg.text === 'string' ? msg.text.trim() : '';
        if (!rawText || rawText.length > 220) return;
        const channel = msg.channel === 'match' ? 'match' : 'team';
        const chatMsg: ChatMessage = {
          id: `msg_${crypto.randomUUID().slice(0, 8)}`,
          channel,
          senderId: userId,
          senderName: authedConn.username,
          text: rawText,
          timestamp: Date.now(),
        };

        if (channel === 'match' && authedConn.matchId) {
          const match = matches.get(authedConn.matchId);
          if (!match) return;
          for (const p of match.players.values()) {
            if (p.connected && !isBlocked(p.userId, userId)) {
              sendToUser(p.userId, { type: 'chat:message', message: chatMsg });
            }
          }
          // Loud radio/text chatter near Hunter creates slight noise
          const senderPlayer = match.players.get(userId);
          if (senderPlayer && !senderPlayer.eliminated) {
            match.lastSoundAlert = { x: senderPlayer.x, z: senderPlayer.z, time: Date.now() };
          }
        } else if (authedConn.teamId) {
          const team = teams.get(authedConn.teamId);
          if (!team) return;
          for (const m of team.members) {
            if (!isBlocked(m.userId, userId)) {
              sendToUser(m.userId, { type: 'chat:message', message: chatMsg });
            }
          }
        }
        return;
      }

      // Authoritative gameplay inputs
      const match = authedConn.matchId ? matches.get(authedConn.matchId) : null;
      if (!match || match.status !== 'active') return;
      const player = match.players.get(userId);
      if (!player) return;

      if (msg.type === 'match:spectate_switch') {
        if (!player.eliminated) return;
        const targetId = typeof msg.targetUserId === 'string' ? msg.targetUserId : '';
        const target = match.players.get(targetId);
        if (target && !target.eliminated) {
          player.spectatingTargetId = targetId;
        }
        return;
      }

      // Spectators cannot move or interfere with gameplay
      if (player.eliminated) return;

      const now = Date.now();
      const map = MAPS[match.mapId];
      const unlockedDoors = getUnlockedDoorObjectiveIds(match.objectives);

      if (msg.type === 'match:move') {
        const nx = typeof msg.x === 'number' && Number.isFinite(msg.x) ? msg.x : player.x;
        const nz = typeof msg.z === 'number' && Number.isFinite(msg.z) ? msg.z : player.z;
        const ny = typeof msg.y === 'number' && Number.isFinite(msg.y) ? Math.max(0, Math.min(2.2, msg.y)) : 0;
        const yaw = typeof msg.yaw === 'number' && Number.isFinite(msg.yaw) ? msg.yaw : player.yaw;
        const pitch = typeof msg.pitch === 'number' && Number.isFinite(msg.pitch) ? Math.max(-1.45, Math.min(1.45, msg.pitch)) : player.pitch;
        const sprinting = Boolean(msg.sprinting) && player.stamina > 2;
        const crouching = Boolean(msg.crouching);

        const prevCheck = match.lastMoveCheck.get(userId) || { x: player.x, z: player.z, time: now - 50 };
        const elapsed = Math.max(0.03, (now - prevCheck.time) / 1000);
        const dist = Math.hypot(nx - player.x, nz - player.z);
        const maxAllowedDist = MAX_SPRINT_SPEED * elapsed + 1.4; // generous latency jitter allowance

        if (dist > maxAllowedDist) {
          // Flag potential speedhack/teleport anomaly and clamp back
          db.prepare(
            `INSERT INTO anomaly_flags (id, user_id, match_id, flag_type, details_json, created_at)
             VALUES (?, ?, ?, 'impossible_movement', ?, ?)`
          ).run(
            `anom_${crypto.randomUUID().slice(0, 8)}`,
            userId,
            match.id,
            JSON.stringify({ dist, maxAllowedDist, elapsed }),
            new Date().toISOString()
          );
          logSecurityEvent('movement_anomaly_clamped', 'WARN', userId, authedConn.ip, {
            matchId: match.id,
            dist,
            maxAllowedDist,
          });
          ws.send(JSON.stringify({ type: 'match:position_correction', x: player.x, z: player.z }));
          return;
        }

        const resolved = resolveCircleCollisions2D(
          nx,
          nz,
          SURVIVOR_RADIUS,
          map.colliders,
          map.bounds,
          unlockedDoors
        );

        player.x = resolved.x;
        player.y = ny;
        player.z = resolved.z;
        player.yaw = yaw;
        player.pitch = pitch;
        player.sprinting = sprinting;
        player.crouching = crouching;
        match.lastMoveCheck.set(userId, { x: resolved.x, z: resolved.z, time: now });

        if (sprinting) {
          match.lastSoundAlert = { x: player.x, z: player.z, time: now };
        }
        return;
      }

      if (msg.type === 'match:flashlight') {
        const wantOn = Boolean(msg.on);
        player.flashlightOn = wantOn && player.flashlightBattery > 0;
        match.lastSoundAlert = { x: player.x, z: player.z, time: now };
        return;
      }

      if (msg.type === 'match:interact') {
        const objectiveId = typeof msg.objectiveId === 'string' ? msg.objectiveId : '';
        const obj = match.objectives.find((o) => o.id === objectiveId);
        const def = map.objectives.find((o) => o.id === objectiveId);
        if (!obj || !def || obj.completed) return;

        if (obj.requiresObjectiveId) {
          const reqObj = match.objectives.find((o) => o.id === obj.requiresObjectiveId);
          if (!reqObj?.completed) {
            ws.send(JSON.stringify({ type: 'error', error: 'Prerequisite objective not yet completed.' }));
            return;
          }
        }

        const dist = Math.hypot(player.x - obj.x, player.z - obj.z);
        if (dist > 3.8) return;

        const stepDelta = Math.min(0.45, Math.max(0.1, 0.25 / Math.max(0.5, def.holdSeconds)));
        obj.progress = Math.min(1, obj.progress + stepDelta);
        match.lastSoundAlert = { x: obj.x, z: obj.z, time: now };

        if (obj.progress >= 1) {
          obj.completed = true;
          player.objectivesDone += 1;
          if (obj.kind === 'restore_power') {
            match.powerRestored = true;
          }

          const completedCount = match.objectives.filter((o) => o.completed).length;
          if (match.powerRestored && completedCount >= 2) {
            for (const mp of match.players.values()) {
              mp.antiHunterUnlocked = true;
            }
          }

          const allDone = match.objectives.every((o) => o.completed);
          if (allDone) {
            match.extractionUnlocked = true;
            match.lastEventText = `All objectives completed! Extraction is now OPEN at the exit zone.`;
          } else {
            match.lastEventText = `${player.username} completed: ${obj.title}`;
          }
        }
        return;
      }

      if (msg.type === 'match:use_equipment') {
        const kind = msg.kind;
        if (kind === 'flashbang') {
          if (player.flashbangCharges <= 0 || now < player.flashbangCooldownUntil) return;
          player.flashbangCharges -= 1;
          player.flashbangCooldownUntil = now + 10000;
          consumeMatchConsumable(userId, 'item_flashbang', 1);

          const dist = Math.hypot(player.x - match.hunter.x, player.z - match.hunter.z);
          if (dist <= 12 && hasLineOfSight(match.mapId, player.x, player.z, match.hunter.x, match.hunter.z, unlockedDoors)) {
            match.hunter.stunnedUntil = now + 4500;
            match.hunter.state = 'STUNNED';
            match.lastEventText = `${player.username} blinded the Hunter with a Flashbang!`;
          } else {
            match.lastEventText = `${player.username} threw a Flashbang.`;
          }
          return;
        }

        if (kind === 'stun') {
          if (player.stunAmmo <= 0 || now < player.stunCooldownUntil) return;
          const cd = player.weaponUpgradeId === 'upg_reinforced_stun' ? 11000 : 14000;
          const stunMs = player.weaponUpgradeId === 'upg_reinforced_stun' ? 4700 : 3500;
          player.stunAmmo -= 1;
          player.stunCooldownUntil = now + cd;
          consumeMatchConsumable(userId, 'item_stun_ammo', 1);

          const dist = Math.hypot(player.x - match.hunter.x, player.z - match.hunter.z);
          if (dist <= 16 && hasLineOfSight(match.mapId, player.x, player.z, match.hunter.x, match.hunter.z, unlockedDoors)) {
            match.hunter.stunnedUntil = now + stunMs;
            match.hunter.state = 'STUNNED';
            match.lastEventText = `${player.username} stunned the Hunter!`;
          }
          return;
        }

        if (kind === 'activate_anti_hunter') {
          if (!player.antiHunterUnlocked || now < player.antiHunterCooldownUntil || player.antiHunterUsedCount >= 1) {
            return;
          }
          player.antiHunterActiveUntil = now + ANTI_HUNTER_DURATION_MS;
          player.antiHunterCooldownUntil = now + ANTI_HUNTER_DURATION_MS + 30000;
          player.antiHunterUsedCount += 1;
          match.lastEventText = `${player.username} activated the 60s Anti-Hunter Deterrent!`;
          return;
        }

        if (kind === 'fire_anti_hunter') {
          if (now > player.antiHunterActiveUntil) {
            ws.send(JSON.stringify({ type: 'error', error: 'Anti-Hunter ability window has expired.' }));
            return;
          }
          const reach = player.weaponUpgradeId === 'upg_anti_hunter_core' ? 19 : 16;
          const banishMs = player.weaponUpgradeId === 'upg_anti_hunter_core' ? 16000 : 12000;
          const dist = Math.hypot(player.x - match.hunter.x, player.z - match.hunter.z);
          if (dist <= reach && hasLineOfSight(match.mapId, player.x, player.z, match.hunter.x, match.hunter.z, unlockedDoors)) {
            match.hunter.banishedUntil = now + banishMs;
            match.hunter.state = 'RECOVERING';
            match.lastEventText = `${player.username} repelled the Hunter with the Anti-Hunter pulse!`;
          }
          return;
        }
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      if (!authedConn) return;
      const userId = authedConn.userId;

      if (clientsByUser.get(userId) === authedConn) {
        clientsByUser.delete(userId);
      }

      removeUserFromTeam(userId);

      const matchId = authedConn.matchId;
      if (matchId) {
        const match = matches.get(matchId);
        const mp = match?.players.get(userId);
        if (match && mp && match.status === 'active') {
          mp.connected = false;
          const timer = setTimeout(() => {
            const m2 = matches.get(matchId);
            const p2 = m2?.players.get(userId);
            if (m2 && p2 && !p2.connected && m2.status === 'active') {
              p2.eliminated = true;
              m2.lastEventText = `${p2.username} disconnected past the 45s grace window.`;
            }
          }, RECONNECT_GRACE_MS) as unknown as number;
          match.disconnectTimers.set(userId, timer);
        }
      }
    });
  });

  // Authoritative 20 Hz match simulation + matchmaking pairing loop
  setInterval(() => {
    const now = Date.now();

    // Pair waiting matchmaking teams on same map & mode
    if (matchmakingQueue.length >= 2) {
      for (let i = 0; i < matchmakingQueue.length; i++) {
        const a = matchmakingQueue[i];
        const bIdx = matchmakingQueue.findIndex(
          (q, idx) => idx > i && q.mapId === a.mapId && q.mode === a.mode
        );
        if (bIdx > -1) {
          const b = matchmakingQueue[bIdx];
          matchmakingQueue.splice(bIdx, 1);
          matchmakingQueue.splice(i, 1);
          const teamA = teams.get(a.teamId);
          const teamB = teams.get(b.teamId);
          if (teamA && teamB && teamA.members.length + teamB.members.length <= MAX_SURVIVORS_PER_TEAM) {
            for (const m of teamB.members) {
              teamA.members.push({ ...m, isLeader: false });
              const c = clientsByUser.get(m.userId);
              if (c) c.teamId = teamA.teamId;
            }
            teams.delete(teamB.teamId);
            teamByCode.delete(teamB.code);
            startMatchFromTeam(teamA);
          }
          break;
        }
      }
    }

    for (const match of matches.values()) {
      if (match.status !== 'active') continue;
      const dt = Math.min(0.15, (now - match.lastTickAt) / 1000);
      match.lastTickAt = now;
      stepMatch(match, dt, now);
      broadcastMatch(match, { type: 'match:state', snapshot: serializeMatch(match) });
    }
  }, 50);
}
