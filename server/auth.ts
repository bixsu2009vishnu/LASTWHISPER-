import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db, DEFAULT_SETTINGS, logSecurityEvent, runInTransaction } from './db.ts';
import type { PublicProfile, PlayerSettings, RankTier, UserRole } from '../shared/types.ts';

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const BLOCKED_NAMES = ['admin', 'moderator', 'mod', 'system', 'null', 'undefined', 'fuck', 'shit', 'bitch', 'nigger', 'faggot'];

export interface AuthenticatedUser {
  id: string;
  username: string;
  role: UserRole;
  tokenHash: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

// In-memory sliding-window rate limiter
const rateBuckets = new Map<string, number[]>();

export function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const prev = rateBuckets.get(key) ?? [];
  const filtered = prev.filter((ts) => now - ts < windowMs);
  if (filtered.length >= maxRequests) {
    rateBuckets.set(key, filtered);
    return false;
  }
  filtered.push(now);
  rateBuckets.set(key, filtered);
  return true;
}

export function rateLimitMiddleware(bucketName: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${bucketName}:${req.ip || 'unknown'}`;
    if (!checkRateLimit(key, maxRequests, windowMs)) {
      logSecurityEvent('rate_limit_exceeded', 'WARN', req.authUser?.id ?? null, req.ip ?? null, {
        bucketName,
        path: req.path,
      });
      res.status(429).json({ error: 'Too many requests. Please slow down and try again.' });
      return;
    }
    next();
  };
}

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(secret, salt, 64);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function validateUsername(username: unknown): string | null {
  if (typeof username !== 'string') return 'Username must be a string.';
  const trimmed = username.trim();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(trimmed)) {
    return 'Username must be 3-20 characters using only letters, numbers, or underscores.';
  }
  const lower = trimmed.toLowerCase();
  if (BLOCKED_NAMES.some((w) => lower.includes(w))) {
    return 'That username is reserved or not permitted.';
  }
  return null;
}

export function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string') return 'Password is required.';
  if (password.length < 8 || password.length > 128) {
    return 'Password must be between 8 and 128 characters.';
  }
  return null;
}

export function issueSession(userId: string): { token: string; expiresAt: number } {
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(token);
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  db.prepare(
    `INSERT INTO sessions (token_hash, user_id, expires_at, revoked, created_at)
     VALUES (?, ?, ?, 0, ?)`
  ).run(tokenHash, userId, expiresAt, now);
  return { token, expiresAt };
}

export function verifySessionToken(token: string): AuthenticatedUser | null {
  if (!token || typeof token !== 'string' || token.length < 32) return null;
  const tokenHash = hashToken(token);
  const row = db
    .prepare(
      `SELECT s.token_hash, s.user_id, s.expires_at, s.revoked, u.username, u.role, u.deleted_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        token_hash: string;
        user_id: string;
        expires_at: number;
        revoked: number;
        username: string;
        role: UserRole;
        deleted_at: string | null;
      }
    | undefined;

  if (!row) return null;
  if (row.revoked === 1 || row.deleted_at !== null || row.expires_at <= Date.now()) {
    return null;
  }
  return {
    id: row.user_id,
    username: row.username,
    role: row.role,
    tokenHash: row.token_hash,
  };
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const user = verifySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Authentication required or session expired.' });
    return;
  }
  req.authUser = user;
  next();
}

export function requireOwner(req: Request, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role !== 'owner') {
    logSecurityEvent('unauthorized_owner_access', 'HIGH', req.authUser.id, req.ip ?? null, {
      path: req.path,
      role: req.authUser.role,
    });
    res.status(403).json({ error: 'Forbidden: Owner privileges required.' });
    return;
  }
  next();
}

export function getPublicProfileById(userId: string): PublicProfile | null {
  const row = db
    .prepare(
      `SELECT id, username, role, lw_coins, xp, rank_tier, rank_points, selected_skin,
              selected_weapon_upgrade, settings_json, matches_played, matches_won,
              objectives_completed, eliminations
       FROM users
       WHERE id = ? AND deleted_at IS NULL`
    )
    .get(userId) as
    | {
        id: string;
        username: string;
        role: UserRole;
        lw_coins: number;
        xp: number;
        rank_tier: RankTier;
        rank_points: number;
        selected_skin: string;
        selected_weapon_upgrade: string;
        settings_json: string;
        matches_played: number;
        matches_won: number;
        objectives_completed: number;
        eliminations: number;
      }
    | undefined;

  if (!row) return null;

  let settings: PlayerSettings = DEFAULT_SETTINGS;
  try {
    const parsed = JSON.parse(row.settings_json);
    settings = {
      ...DEFAULT_SETTINGS,
      ...parsed,
      controlLayout: {
        ...DEFAULT_SETTINGS.controlLayout,
        ...(parsed.controlLayout || {}),
      },
    };
  } catch {
    settings = DEFAULT_SETTINGS;
  }

  return {
    id: row.id,
    username: row.username,
    role: row.role,
    lwCoins: row.lw_coins,
    xp: row.xp,
    rankTier: row.rank_tier,
    rankPoints: row.rank_points,
    selectedSkin: row.selected_skin,
    selectedWeaponUpgrade: row.selected_weapon_upgrade,
    matchesPlayed: row.matches_played,
    matchesWon: row.matches_won,
    objectivesCompleted: row.objectives_completed,
    eliminations: row.eliminations,
    settings,
  };
}

export function createUserAccount(params: {
  username: string;
  email?: string;
  password: string;
  role: UserRole;
}): { userId: string; recoveryCode: string } {
  const userId = `usr_${crypto.randomUUID()}`;
  const recoveryCode = `LW-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const passwordHash = hashSecret(params.password);
  const recoveryHash = hashSecret(recoveryCode);
  const now = new Date().toISOString();

  runInTransaction(() => {
    db.prepare(
      `INSERT INTO users (
         id, username, email, password_hash, recovery_code_hash, role,
         lw_coins, xp, rank_tier, rank_points, selected_skin, selected_weapon_upgrade,
         settings_json, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, 500, 0, 'Initiate', 100, 'skin_scout', 'upg_standard_cell', ?, ?)`
    ).run(
      userId,
      params.username.trim(),
      params.email?.trim() || null,
      passwordHash,
      recoveryHash,
      params.role,
      JSON.stringify(DEFAULT_SETTINGS),
      now
    );

    // Grant starter items securely on the server
    db.prepare(
      `INSERT INTO inventory_items (id, user_id, item_id, item_type, quantity, acquired_at)
       VALUES (?, ?, 'skin_scout', 'skin', 1, ?),
              (?, ?, 'upg_standard_cell', 'upgrade', 1, ?),
              (?, ?, 'item_flashbang', 'consumable', 2, ?),
              (?, ?, 'item_stun_ammo', 'consumable', 3, ?)`
    ).run(
      `inv_${crypto.randomUUID()}`,
      userId,
      now,
      `inv_${crypto.randomUUID()}`,
      userId,
      now,
      `inv_${crypto.randomUUID()}`,
      userId,
      now,
      `inv_${crypto.randomUUID()}`,
      userId,
      now
    );
  });

  return { userId, recoveryCode };
}

export function ownerExists(): boolean {
  const row = db
    .prepare(`SELECT 1 AS found FROM users WHERE role = 'owner' AND deleted_at IS NULL LIMIT 1`)
    .get() as { found?: number } | undefined;
  return Boolean(row?.found);
}
