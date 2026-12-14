import crypto from 'node:crypto';
import { db, computeRankTier, logSecurityEvent, runInTransaction } from './db.ts';
import type { InventoryEntry, MatchHistoryRecord, StoreItem, TransactionRecord } from '../shared/types.ts';

export const STORE_CATALOG: StoreItem[] = [
  {
    id: 'skin_scout',
    name: 'Field Scout Rig',
    description: 'Standard charcoal tactical jacket with muted olive trim.',
    category: 'skin',
    priceCoins: 0,
    accentHex: '#4f5d54',
  },
  {
    id: 'skin_forest_ranger',
    name: 'Blackpine Ranger',
    description: 'Rain-treated moss cloak built for Midnight Forest survival.',
    category: 'skin',
    priceCoins: 350,
    accentHex: '#3fa36c',
  },
  {
    id: 'skin_ward_medic',
    name: 'Quarantine Orderly',
    description: 'Hospital hazard coat with pale reflective medical strips.',
    category: 'skin',
    priceCoins: 450,
    accentHex: '#6c8b85',
  },
  {
    id: 'skin_foundry_rig',
    name: 'Foundry Welder',
    description: 'Reinforced industrial apron and rusted steel shoulder plate.',
    category: 'skin',
    priceCoins: 550,
    accentHex: '#8a6c4c',
  },
  {
    id: 'skin_night_stalker',
    name: 'Blackwood Envoy',
    description: 'Dark tailored estate coat with muted silver lapel.',
    category: 'skin',
    priceCoins: 750,
    accentHex: '#596370',
  },
  {
    id: 'upg_standard_cell',
    name: 'Standard Stun Emitter',
    description: 'Factory-issued deterrent capacitor. Balanced charge recovery.',
    category: 'upgrade',
    priceCoins: 0,
    statNote: 'Base 60s Anti-Hunter window · 14s stun cooldown',
  },
  {
    id: 'upg_reinforced_stun',
    name: 'Reinforced Stun Capacitor',
    description: 'Extends Hunter stun duration and tightens stun discharge cooldown.',
    category: 'upgrade',
    priceCoins: 400,
    statNote: '+1.2s Stun duration · 11s stun cooldown',
  },
  {
    id: 'upg_high_cap_battery',
    name: 'High-Capacity Flashlight Cell',
    description: 'Slows flashlight battery drain by 35% during long blackouts.',
    category: 'upgrade',
    priceCoins: 350,
    statNote: '+35% Flashlight battery efficiency',
  },
  {
    id: 'upg_anti_hunter_core',
    name: 'Overcharged Deterrent Core',
    description: 'Amplifies the 60-second Anti-Hunter pulse range and banishment time.',
    category: 'upgrade',
    priceCoins: 650,
    statNote: '+3m Pulse reach · +4s Hunter banish',
  },
  {
    id: 'item_flashbang',
    name: 'Tactical Flashbang (x1)',
    description: 'Blinds and stuns the Hunter in line of sight for 4.5 seconds.',
    category: 'consumable',
    priceCoins: 90,
    statNote: 'Consumable charge carried into match',
  },
  {
    id: 'item_stun_ammo',
    name: 'Stun Cartridge Pack (x2)',
    description: 'Non-lethal arc cartridges for temporary Hunter deterrence.',
    category: 'consumable',
    priceCoins: 80,
    statNote: '+2 Stun cartridges in loadout',
  },
  {
    id: 'exch_xp_to_coins_small',
    name: 'Field XP Exchange (150 XP → 100 LW)',
    description: 'Convert earned survival experience into LW Coins.',
    category: 'exchange',
    priceCoins: 0,
    xpCost: 150,
    coinGrant: 100,
    statNote: 'Server-validated XP conversion',
  },
  {
    id: 'exch_xp_to_coins_large',
    name: 'Veteran XP Exchange (400 XP → 300 LW)',
    description: 'Convert larger veteran XP reserves into LW Coins.',
    category: 'exchange',
    priceCoins: 0,
    xpCost: 400,
    coinGrant: 300,
    statNote: 'Server-validated XP conversion',
  },
];

export function getUserInventory(userId: string): InventoryEntry[] {
  const rows = db
    .prepare(
      `SELECT item_id, item_type, quantity, acquired_at
       FROM inventory_items
       WHERE user_id = ? AND quantity > 0
       ORDER BY acquired_at ASC`
    )
    .all(userId) as Array<{
    item_id: string;
    item_type: 'skin' | 'upgrade' | 'consumable';
    quantity: number;
    acquired_at: string;
  }>;

  return rows.map((r) => ({
    itemId: r.item_id,
    itemType: r.item_type,
    quantity: r.quantity,
    acquiredAt: r.acquired_at,
  }));
}

export function getUserTransactions(userId: string): TransactionRecord[] {
  const rows = db
    .prepare(
      `SELECT id, type, amount, balance_after, metadata_json, created_at
       FROM transactions
       WHERE user_id = ?
       ORDER BY created_at DESC
       LIMIT 30`
    )
    .all(userId) as Array<{
    id: string;
    type: string;
    amount: number;
    balance_after: number;
    metadata_json: string;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    type: r.type,
    amount: r.amount,
    balanceAfter: r.balance_after,
    metadata: JSON.parse(r.metadata_json),
    createdAt: r.created_at,
  }));
}

export function getUserMatchHistory(userId: string): MatchHistoryRecord[] {
  const rows = db
    .prepare(
      `SELECT m.id, m.map_id, m.mode, m.winner, m.duration_sec,
              mrc.coins_earned, mrc.xp_earned, mrc.rank_delta, mrc.survived, m.created_at
       FROM match_rewards_claimed mrc
       JOIN matches m ON m.id = mrc.match_id
       WHERE mrc.user_id = ?
       ORDER BY m.created_at DESC
       LIMIT 25`
    )
    .all(userId) as Array<{
    id: string;
    map_id: MatchHistoryRecord['mapId'];
    mode: MatchHistoryRecord['mode'];
    winner: MatchHistoryRecord['winner'];
    duration_sec: number;
    coins_earned: number;
    xp_earned: number;
    rank_delta: number;
    survived: number;
    created_at: string;
  }>;

  return rows.map((r) => ({
    id: r.id,
    mapId: r.map_id,
    mode: r.mode,
    winner: r.winner,
    durationSec: r.duration_sec,
    coinsEarned: r.coins_earned,
    xpEarned: r.xp_earned,
    rankDelta: r.rank_delta,
    survived: r.survived === 1,
    createdAt: r.created_at,
  }));
}

export function purchaseStoreItem(params: {
  userId: string;
  itemId: string;
  idempotencyKey: string;
  ip: string | null;
}): { ok: true; balanceAfter: number; duplicate: boolean } | { ok: false; status: number; error: string } {
  const { userId, itemId, idempotencyKey, ip } = params;
  if (!idempotencyKey || typeof idempotencyKey !== 'string' || idempotencyKey.length < 8 || idempotencyKey.length > 80) {
    return { ok: false, status: 400, error: 'Valid idempotencyKey is required.' };
  }

  const item = STORE_CATALOG.find((x) => x.id === itemId);
  if (!item) {
    return { ok: false, status: 404, error: 'Store item not found.' };
  }

  return runInTransaction(() => {
    const existingTx = db
      .prepare(`SELECT user_id, balance_after FROM transactions WHERE idempotency_key = ?`)
      .get(idempotencyKey) as { user_id: string; balance_after: number } | undefined;

    if (existingTx) {
      if (existingTx.user_id !== userId) {
        logSecurityEvent('idempotency_key_cross_user', 'HIGH', userId, ip, { itemId });
        return { ok: false, status: 403, error: 'Invalid transaction key.' };
      }
      return { ok: true, balanceAfter: existingTx.balance_after, duplicate: true };
    }

    const user = db
      .prepare(`SELECT lw_coins, xp FROM users WHERE id = ? AND deleted_at IS NULL`)
      .get(userId) as { lw_coins: number; xp: number } | undefined;

    if (!user) {
      return { ok: false, status: 404, error: 'Player account not found.' };
    }

    const now = new Date().toISOString();

    if (item.category === 'exchange') {
      const xpCost = item.xpCost ?? 0;
      const coinGrant = item.coinGrant ?? 0;
      if (xpCost <= 0 || coinGrant <= 0) {
        return { ok: false, status: 400, error: 'Invalid exchange bundle.' };
      }
      if (user.xp < xpCost) {
        return { ok: false, status: 400, error: `Insufficient XP. Requires ${xpCost} XP.` };
      }
      const newCoins = user.lw_coins + coinGrant;
      db.prepare(`UPDATE users SET xp = xp - ?, lw_coins = ? WHERE id = ? AND xp >= ?`).run(
        xpCost,
        newCoins,
        userId,
        xpCost
      );
      db.prepare(
        `INSERT INTO transactions (id, idempotency_key, user_id, type, amount, balance_after, metadata_json, created_at)
         VALUES (?, ?, ?, 'exchange', ?, ?, ?, ?)`
      ).run(
        `tx_${crypto.randomUUID()}`,
        idempotencyKey,
        userId,
        coinGrant,
        newCoins,
        JSON.stringify({ itemId, xpCost }),
        now
      );
      return { ok: true, balanceAfter: newCoins, duplicate: false };
    }

    // Ownership duplicate check for non-consumables
    if (item.category === 'skin' || item.category === 'upgrade') {
      const owned = db
        .prepare(`SELECT quantity FROM inventory_items WHERE user_id = ? AND item_id = ?`)
        .get(userId, item.id) as { quantity: number } | undefined;
      if (owned && owned.quantity > 0) {
        return { ok: false, status: 409, error: 'You already own this item.' };
      }
    }

    if (user.lw_coins < item.priceCoins) {
      return { ok: false, status: 400, error: 'Insufficient LW Coins.' };
    }

    const newBalance = user.lw_coins - item.priceCoins;
    const upd = db
      .prepare(`UPDATE users SET lw_coins = ? WHERE id = ? AND lw_coins >= ?`)
      .run(newBalance, userId, item.priceCoins);
    if (upd.changes === 0) {
      return { ok: false, status: 400, error: 'Balance check failed.' };
    }

    const grantQty = item.id === 'item_stun_ammo' ? 2 : 1;
    const existingInv = db
      .prepare(`SELECT id, quantity FROM inventory_items WHERE user_id = ? AND item_id = ?`)
      .get(userId, item.id) as { id: string; quantity: number } | undefined;

    if (existingInv) {
      db.prepare(`UPDATE inventory_items SET quantity = quantity + ? WHERE id = ?`).run(
        grantQty,
        existingInv.id
      );
    } else {
      db.prepare(
        `INSERT INTO inventory_items (id, user_id, item_id, item_type, quantity, acquired_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(`inv_${crypto.randomUUID()}`, userId, item.id, item.category, grantQty, now);
    }

    db.prepare(
      `INSERT INTO transactions (id, idempotency_key, user_id, type, amount, balance_after, metadata_json, created_at)
       VALUES (?, ?, ?, 'purchase', ?, ?, ?, ?)`
    ).run(
      `tx_${crypto.randomUUID()}`,
      idempotencyKey,
      userId,
      -item.priceCoins,
      newBalance,
      JSON.stringify({ itemId: item.id, grantQty }),
      now
    );

    return { ok: true, balanceAfter: newBalance, duplicate: false };
  });
}

export function equipOwnedItem(userId: string, itemId: string): { ok: true } | { ok: false; status: number; error: string } {
  const item = STORE_CATALOG.find((x) => x.id === itemId);
  if (!item || (item.category !== 'skin' && item.category !== 'upgrade')) {
    return { ok: false, status: 400, error: 'Item cannot be equipped.' };
  }

  const owned = db
    .prepare(`SELECT quantity FROM inventory_items WHERE user_id = ? AND item_id = ? AND quantity > 0`)
    .get(userId, itemId) as { quantity: number } | undefined;

  if (!owned) {
    return { ok: false, status: 403, error: 'You do not own this item.' };
  }

  if (item.category === 'skin') {
    db.prepare(`UPDATE users SET selected_skin = ? WHERE id = ?`).run(itemId, userId);
  } else {
    db.prepare(`UPDATE users SET selected_weapon_upgrade = ? WHERE id = ?`).run(itemId, userId);
  }
  return { ok: true };
}

export function consumeMatchConsumable(userId: string, itemId: 'item_flashbang' | 'item_stun_ammo', amount: number): void {
  if (amount <= 0) return;
  db.prepare(
    `UPDATE inventory_items
     SET quantity = MAX(0, quantity - ?)
     WHERE user_id = ? AND item_id = ?`
  ).run(amount, userId, itemId);
}

export function settleMatchRewards(params: {
  matchId: string;
  mapId: string;
  mode: 'casual' | 'ranked';
  winner: 'survivors' | 'hunter' | 'timeout';
  durationSec: number;
  participants: Array<{
    userId: string;
    survived: boolean;
    objectivesDone: number;
    eliminated: boolean;
  }>;
}): void {
  const { matchId, mapId, mode, winner, durationSec, participants } = params;
  const now = new Date().toISOString();

  runInTransaction(() => {
    db.prepare(
      `INSERT OR IGNORE INTO matches (id, map_id, mode, winner, duration_sec, survivors_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(matchId, mapId, mode, winner, durationSec, JSON.stringify(participants), now);

    for (const p of participants) {
      const alreadyClaimed = db
        .prepare(`SELECT 1 AS c FROM match_rewards_claimed WHERE match_id = ? AND user_id = ?`)
        .get(matchId, p.userId) as { c?: number } | undefined;
      if (alreadyClaimed?.c) continue;

      const userRow = db
        .prepare(`SELECT lw_coins, xp, rank_points FROM users WHERE id = ? AND deleted_at IS NULL`)
        .get(p.userId) as { lw_coins: number; xp: number; rank_points: number } | undefined;
      if (!userRow) continue;

      const won = winner === 'survivors' && p.survived;
      const baseCoins = won ? 140 : winner === 'survivors' ? 80 : 35;
      const objBonusCoins = p.objectivesDone * 25;
      const rankedMultiplier = mode === 'ranked' ? 1.25 : 1.0;
      const coinsEarned = Math.round((baseCoins + objBonusCoins) * rankedMultiplier);
      const xpEarned = Math.round((won ? 180 : 75) + p.objectivesDone * 35);

      let rankDelta = 0;
      if (mode === 'ranked') {
        rankDelta = won ? 35 + p.objectivesDone * 5 : p.objectivesDone >= 2 ? 5 : -20;
      } else {
        rankDelta = won ? 8 : 2;
      }

      const newCoins = userRow.lw_coins + coinsEarned;
      const newXp = userRow.xp + xpEarned;
      const newRankPoints = Math.max(0, userRow.rank_points + rankDelta);
      const newTier = computeRankTier(newRankPoints);

      db.prepare(
        `UPDATE users
         SET lw_coins = ?,
             xp = ?,
             rank_points = ?,
             rank_tier = ?,
             matches_played = matches_played + 1,
             matches_won = matches_won + ?,
             objectives_completed = objectives_completed + ?,
             eliminations = eliminations + ?
         WHERE id = ?`
      ).run(
        newCoins,
        newXp,
        newRankPoints,
        newTier,
        won ? 1 : 0,
        p.objectivesDone,
        p.eliminated ? 1 : 0,
        p.userId
      );

      db.prepare(
        `INSERT INTO match_rewards_claimed (match_id, user_id, coins_earned, xp_earned, rank_delta, survived, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(matchId, p.userId, coinsEarned, xpEarned, rankDelta, p.survived ? 1 : 0, now);

      db.prepare(
        `INSERT INTO transactions (id, idempotency_key, user_id, type, amount, balance_after, metadata_json, created_at)
         VALUES (?, ?, ?, 'match_reward', ?, ?, ?, ?)`
      ).run(
        `tx_${crypto.randomUUID()}`,
        `match_reward:${matchId}:${p.userId}`,
        p.userId,
        coinsEarned,
        newCoins,
        JSON.stringify({ matchId, mapId, mode, winner, xpEarned, rankDelta }),
        now
      );
    }
  });
}
