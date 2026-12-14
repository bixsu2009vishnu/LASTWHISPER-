import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import type { PlayerSettings, RankTier } from '../shared/types.ts';

const dbPath = path.resolve(process.env.DB_PATH || './data/lastwhisper.db');
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    email TEXT UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    recovery_code_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('owner', 'player')),
    lw_coins INTEGER NOT NULL DEFAULT 500 CHECK (lw_coins >= 0),
    xp INTEGER NOT NULL DEFAULT 0 CHECK (xp >= 0),
    rank_tier TEXT NOT NULL DEFAULT 'Initiate',
    rank_points INTEGER NOT NULL DEFAULT 100 CHECK (rank_points >= 0),
    selected_skin TEXT NOT NULL DEFAULT 'skin_scout',
    selected_weapon_upgrade TEXT NOT NULL DEFAULT 'upg_standard_cell',
    settings_json TEXT NOT NULL,
    matches_played INTEGER NOT NULL DEFAULT 0,
    matches_won INTEGER NOT NULL DEFAULT 0,
    objectives_completed INTEGER NOT NULL DEFAULT 0,
    eliminations INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    deleted_at TEXT
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    revoked INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS inventory_items (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_id TEXT NOT NULL,
    item_type TEXT NOT NULL CHECK (item_type IN ('skin', 'upgrade', 'consumable')),
    quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 0),
    acquired_at TEXT NOT NULL,
    UNIQUE(user_id, item_id)
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    idempotency_key TEXT NOT NULL UNIQUE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    amount INTEGER NOT NULL,
    balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
    metadata_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS matches (
    id TEXT PRIMARY KEY,
    map_id TEXT NOT NULL,
    mode TEXT NOT NULL CHECK (mode IN ('casual', 'ranked')),
    winner TEXT NOT NULL CHECK (winner IN ('survivors', 'hunter', 'timeout')),
    duration_sec INTEGER NOT NULL,
    survivors_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS match_rewards_claimed (
    match_id TEXT NOT NULL,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    coins_earned INTEGER NOT NULL,
    xp_earned INTEGER NOT NULL,
    rank_delta INTEGER NOT NULL,
    survived INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (match_id, user_id)
  );

  CREATE TABLE IF NOT EXISTS reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    target_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason TEXT NOT NULL,
    details TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS blocks (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, blocked_user_id)
  );

  CREATE TABLE IF NOT EXISTS security_logs (
    id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL,
    user_id TEXT,
    ip TEXT,
    details_json TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS anomaly_flags (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_id TEXT,
    flag_type TEXT NOT NULL,
    details_json TEXT NOT NULL,
    reviewed INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
`);

export const DEFAULT_SETTINGS: PlayerSettings = {
  lookSensitivity: 1.0,
  cameraMode: 'fpp',
  resolutionScale: 0.9,
  graphicsQuality: 'medium',
  masterVolume: 0.8,
  musicVolume: 0.55,
  effectsVolume: 0.85,
  voiceVolume: 0.8,
  micEnabledByDefault: false,
  hideStatusBarsInMatch: true,
  controlLayout: {
    joystickSize: 1.0,
    buttonScale: 1.0,
    hudOpacity: 0.88,
    swapJoysticks: false,
  },
};

export function computeRankTier(rankPoints: number): RankTier {
  if (rankPoints >= 1600) return 'Apex';
  if (rankPoints >= 1100) return 'Warden';
  if (rankPoints >= 700) return 'Survivor';
  if (rankPoints >= 400) return 'Tracker';
  if (rankPoints >= 200) return 'Watcher';
  return 'Initiate';
}

export function logSecurityEvent(
  eventType: string,
  severity: 'INFO' | 'WARN' | 'HIGH' | 'CRITICAL',
  userId: string | null,
  ip: string | null,
  details: Record<string, unknown>
): void {
  try {
    const id = `sec_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    db.prepare(
      `INSERT INTO security_logs (id, event_type, severity, user_id, ip, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, eventType, severity, userId, ip, JSON.stringify(details), new Date().toISOString());
  } catch {
    // Never throw from logger
  }
}

export function runInTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors
    }
    throw err;
  }
}
