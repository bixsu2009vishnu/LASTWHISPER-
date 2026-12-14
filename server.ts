import http from 'node:http';
import crypto from 'node:crypto';
import path from 'node:path';
import express from 'express';
import {
  createUserAccount,
  getPublicProfileById,
  hashSecret,
  issueSession,
  ownerExists,
  rateLimitMiddleware,
  requireAuth,
  requireOwner,
  validatePassword,
  validateUsername,
  verifySecret,
} from './server/auth.ts';
import { db, DEFAULT_SETTINGS, logSecurityEvent } from './server/db.ts';
import {
  equipOwnedItem,
  getUserInventory,
  getUserMatchHistory,
  getUserTransactions,
  purchaseStoreItem,
  STORE_CATALOG,
} from './server/economy.ts';
import { attachMultiplayerServer } from './server/multiplayer.ts';
import { runLiveSecurityAudit } from './server/securityAudit.ts';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers (avoid X-Frame-Options because AI Studio previews in an iframe)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'microphone=(self), fullscreen=(self)');
    next();
  });

  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, runtime: 'node22-express-ws-sqlite' });
  });

  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const hasEnvPasscode = Boolean(process.env.OWNER_BOOTSTRAP_PASSCODE?.trim());
    res.json({
      ownerClaimed: ownerExists(),
      requiresEnvPasscode: hasEnvPasscode,
    });
  });

  app.post('/api/auth/claim-owner', rateLimitMiddleware('auth', 10, 60000), (req, res) => {
    const hasEnvPasscode = Boolean(process.env.OWNER_BOOTSTRAP_PASSCODE?.trim());
    if (ownerExists()) {
      res.status(409).json({ error: 'Owner account is already claimed.' });
      return;
    }

    const { username, password, passcode } = req.body ?? {};
    if (hasEnvPasscode) {
      if (typeof passcode !== 'string' || passcode !== process.env.OWNER_BOOTSTRAP_PASSCODE) {
        logSecurityEvent('invalid_owner_passcode', 'HIGH', null, req.ip ?? null, {});
        res.status(403).json({ error: 'Invalid owner bootstrap passcode.' });
        return;
      }
    }

    const uErr = validateUsername(username);
    if (uErr) {
      res.status(400).json({ error: uErr });
      return;
    }
    const pErr = validatePassword(password);
    if (pErr) {
      res.status(400).json({ error: pErr });
      return;
    }

    const existing = db
      .prepare(`SELECT 1 AS e FROM users WHERE username = ?`)
      .get(username.trim()) as { e?: number } | undefined;
    if (existing?.e) {
      res.status(409).json({ error: 'Username is already taken.' });
      return;
    }

    const created = createUserAccount({ username, password, role: 'owner' });
    const session = issueSession(created.userId);
    const profile = getPublicProfileById(created.userId);
    logSecurityEvent('owner_account_claimed', 'INFO', created.userId, req.ip ?? null, {});
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      recoveryCode: created.recoveryCode,
      profile,
    });
  });

  app.post('/api/auth/register', rateLimitMiddleware('auth', 12, 60000), (req, res) => {
    const { username, email, password } = req.body ?? {};
    const uErr = validateUsername(username);
    if (uErr) {
      res.status(400).json({ error: uErr });
      return;
    }
    const pErr = validatePassword(password);
    if (pErr) {
      res.status(400).json({ error: pErr });
      return;
    }

    const trimmedEmail = typeof email === 'string' && email.trim() ? email.trim() : undefined;
    if (trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
      return;
    }

    const existing = db
      .prepare(`SELECT 1 AS e FROM users WHERE username = ?`)
      .get(username.trim()) as { e?: number } | undefined;
    if (existing?.e) {
      res.status(409).json({ error: 'That survivor callsign is already registered.' });
      return;
    }

    if (trimmedEmail) {
      const existingEmail = db
        .prepare(`SELECT 1 AS e FROM users WHERE email = ?`)
        .get(trimmedEmail) as { e?: number } | undefined;
      if (existingEmail?.e) {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
    }

    // Strictly enforce 'player' role on public registration
    const created = createUserAccount({
      username,
      email: trimmedEmail,
      password,
      role: 'player',
    });
    const session = issueSession(created.userId);
    const profile = getPublicProfileById(created.userId);
    res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      recoveryCode: created.recoveryCode,
      profile,
    });
  });

  app.post('/api/auth/login', rateLimitMiddleware('auth', 15, 60000), (req, res) => {
    const { username, password } = req.body ?? {};
    if (typeof username !== 'string' || typeof password !== 'string') {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const row = db
      .prepare(`SELECT id, password_hash, deleted_at FROM users WHERE username = ?`)
      .get(username.trim()) as { id: string; password_hash: string; deleted_at: string | null } | undefined;

    if (!row || row.deleted_at !== null || !verifySecret(password, row.password_hash)) {
      logSecurityEvent('failed_login', 'WARN', row?.id ?? null, req.ip ?? null, {
        username: username.trim().slice(0, 24),
      });
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    const session = issueSession(row.id);
    const profile = getPublicProfileById(row.id);
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      profile,
    });
  });

  app.post('/api/auth/recover', rateLimitMiddleware('auth', 8, 60000), (req, res) => {
    const { username, recoveryCode, newPassword } = req.body ?? {};
    if (typeof username !== 'string' || typeof recoveryCode !== 'string') {
      res.status(400).json({ error: 'Username and recovery code are required.' });
      return;
    }
    const pErr = validatePassword(newPassword);
    if (pErr) {
      res.status(400).json({ error: pErr });
      return;
    }

    const row = db
      .prepare(`SELECT id, recovery_code_hash, deleted_at FROM users WHERE username = ?`)
      .get(username.trim()) as { id: string; recovery_code_hash: string; deleted_at: string | null } | undefined;

    if (!row || row.deleted_at !== null || !verifySecret(recoveryCode.trim(), row.recovery_code_hash)) {
      logSecurityEvent('failed_account_recovery', 'WARN', row?.id ?? null, req.ip ?? null, {});
      res.status(401).json({ error: 'Invalid username or recovery code.' });
      return;
    }

    const newHash = hashSecret(newPassword);
    const nextRecovery = `LW-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    db.prepare(`UPDATE users SET password_hash = ?, recovery_code_hash = ? WHERE id = ?`).run(
      newHash,
      hashSecret(nextRecovery),
      row.id
    );
    // Revoke all old sessions after password reset
    db.prepare(`UPDATE sessions SET revoked = 1 WHERE user_id = ?`).run(row.id);

    const session = issueSession(row.id);
    const profile = getPublicProfileById(row.id);
    logSecurityEvent('account_recovered', 'INFO', row.id, req.ip ?? null, {});
    res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      recoveryCode: nextRecovery,
      profile,
    });
  });

  app.post('/api/auth/logout', requireAuth, (req, res) => {
    db.prepare(`UPDATE sessions SET revoked = 1 WHERE token_hash = ?`).run(req.authUser!.tokenHash);
    res.json({ ok: true });
  });

  app.get('/api/profile/me', requireAuth, (req, res) => {
    const userId = req.authUser!.id;
    const profile = getPublicProfileById(userId);
    if (!profile) {
      res.status(404).json({ error: 'Profile not found.' });
      return;
    }
    const inventory = getUserInventory(userId);
    const transactions = getUserTransactions(userId);
    const matchHistory = getUserMatchHistory(userId);
    const blockedRows = db
      .prepare(
        `SELECT u.id, u.username
         FROM blocks b
         JOIN users u ON u.id = b.blocked_user_id
         WHERE b.user_id = ?`
      )
      .all(userId) as Array<{ id: string; username: string }>;

    res.json({
      profile,
      inventory,
      transactions,
      matchHistory,
      blockedUsers: blockedRows,
    });
  });

  app.patch('/api/profile/settings', requireAuth, (req, res) => {
    const userId = req.authUser!.id;
    const raw = req.body ?? {};
    const current = getPublicProfileById(userId)?.settings ?? DEFAULT_SETTINGS;

    // Strict allowlist of PlayerSettings fields (never accept lwCoins, role, xp, etc.)
    const nextSettings = {
      lookSensitivity:
        typeof raw.lookSensitivity === 'number'
          ? Math.max(0.3, Math.min(2.5, raw.lookSensitivity))
          : current.lookSensitivity,
      cameraMode: raw.cameraMode === 'tpp' ? 'tpp' : raw.cameraMode === 'fpp' ? 'fpp' : current.cameraMode,
      resolutionScale:
        typeof raw.resolutionScale === 'number'
          ? Math.max(0.55, Math.min(1.0, raw.resolutionScale))
          : current.resolutionScale,
      graphicsQuality:
        raw.graphicsQuality === 'low' || raw.graphicsQuality === 'medium' || raw.graphicsQuality === 'high'
          ? raw.graphicsQuality
          : current.graphicsQuality,
      masterVolume:
        typeof raw.masterVolume === 'number'
          ? Math.max(0, Math.min(1, raw.masterVolume))
          : current.masterVolume,
      musicVolume:
        typeof raw.musicVolume === 'number'
          ? Math.max(0, Math.min(1, raw.musicVolume))
          : current.musicVolume,
      effectsVolume:
        typeof raw.effectsVolume === 'number'
          ? Math.max(0, Math.min(1, raw.effectsVolume))
          : current.effectsVolume,
      voiceVolume:
        typeof raw.voiceVolume === 'number'
          ? Math.max(0, Math.min(1, raw.voiceVolume))
          : current.voiceVolume,
      micEnabledByDefault:
        typeof raw.micEnabledByDefault === 'boolean'
          ? raw.micEnabledByDefault
          : current.micEnabledByDefault,
      hideStatusBarsInMatch:
        typeof raw.hideStatusBarsInMatch === 'boolean'
          ? raw.hideStatusBarsInMatch
          : current.hideStatusBarsInMatch,
      controlLayout: {
        joystickSize:
          typeof raw.controlLayout?.joystickSize === 'number'
            ? Math.max(0.75, Math.min(1.4, raw.controlLayout.joystickSize))
            : current.controlLayout.joystickSize,
        buttonScale:
          typeof raw.controlLayout?.buttonScale === 'number'
            ? Math.max(0.75, Math.min(1.4, raw.controlLayout.buttonScale))
            : current.controlLayout.buttonScale,
        hudOpacity:
          typeof raw.controlLayout?.hudOpacity === 'number'
            ? Math.max(0.45, Math.min(1.0, raw.controlLayout.hudOpacity))
            : current.controlLayout.hudOpacity,
        swapJoysticks:
          typeof raw.controlLayout?.swapJoysticks === 'boolean'
            ? raw.controlLayout.swapJoysticks
            : current.controlLayout.swapJoysticks,
      },
    };

    db.prepare(`UPDATE users SET settings_json = ? WHERE id = ?`).run(JSON.stringify(nextSettings), userId);
    res.json({ profile: getPublicProfileById(userId) });
  });

  app.post('/api/profile/equip', requireAuth, (req, res) => {
    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId : '';
    const out = equipOwnedItem(req.authUser!.id, itemId);
    if (!out.ok) {
      res.status(out.status).json({ error: out.error });
      return;
    }
    res.json({ profile: getPublicProfileById(req.authUser!.id) });
  });

  app.delete('/api/profile/me', requireAuth, (req, res) => {
    const userId = req.authUser!.id;
    const now = new Date().toISOString();
    const anonName = `deleted_${crypto.randomBytes(4).toString('hex')}`;
    db.prepare(
      `UPDATE users
       SET deleted_at = ?, username = ?, email = NULL, settings_json = '{}'
       WHERE id = ?`
    ).run(now, anonName, userId);
    db.prepare(`UPDATE sessions SET revoked = 1 WHERE user_id = ?`).run(userId);
    logSecurityEvent('account_deleted', 'INFO', userId, req.ip ?? null, {});
    res.json({ ok: true });
  });

  app.get('/api/store/catalog', (_req, res) => {
    res.json({ items: STORE_CATALOG });
  });

  app.post('/api/store/purchase', requireAuth, rateLimitMiddleware('store', 20, 60000), (req, res) => {
    const itemId = typeof req.body?.itemId === 'string' ? req.body.itemId : '';
    const idempotencyKey = typeof req.body?.idempotencyKey === 'string' ? req.body.idempotencyKey : '';
    const result = purchaseStoreItem({
      userId: req.authUser!.id,
      itemId,
      idempotencyKey,
      ip: req.ip ?? null,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      ok: true,
      duplicate: result.duplicate,
      balanceAfter: result.balanceAfter,
      profile: getPublicProfileById(req.authUser!.id),
      inventory: getUserInventory(req.authUser!.id),
      transactions: getUserTransactions(req.authUser!.id),
    });
  });

  app.get('/api/rankings', (_req, res) => {
    // Strictly omit PII (email, user id, hashes) from public rankings
    const rows = db
      .prepare(
        `SELECT username, rank_tier, rank_points, matches_won, matches_played, objectives_completed
         FROM users
         WHERE deleted_at IS NULL
         ORDER BY rank_points DESC, matches_won DESC
         LIMIT 50`
      )
      .all() as Array<{
      username: string;
      rank_tier: string;
      rank_points: number;
      matches_won: number;
      matches_played: number;
      objectives_completed: number;
    }>;

    res.json({
      rankings: rows.map((r, idx) => ({
        position: idx + 1,
        username: r.username,
        rankTier: r.rank_tier,
        rankPoints: r.rank_points,
        matchesWon: r.matches_won,
        matchesPlayed: r.matches_played,
        objectivesCompleted: r.objectives_completed,
      })),
    });
  });

  app.post('/api/social/block', requireAuth, (req, res) => {
    const targetUsername = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
    const target = db
      .prepare(`SELECT id FROM users WHERE username = ? AND deleted_at IS NULL`)
      .get(targetUsername) as { id: string } | undefined;
    if (!target || target.id === req.authUser!.id) {
      res.status(404).json({ error: 'Target player not found.' });
      return;
    }
    db.prepare(`INSERT OR IGNORE INTO blocks (user_id, blocked_user_id, created_at) VALUES (?, ?, ?)`).run(
      req.authUser!.id,
      target.id,
      new Date().toISOString()
    );
    res.json({ ok: true });
  });

  app.delete('/api/social/block/:targetUserId', requireAuth, (req, res) => {
    db.prepare(`DELETE FROM blocks WHERE user_id = ? AND blocked_user_id = ?`).run(
      req.authUser!.id,
      req.params.targetUserId
    );
    res.json({ ok: true });
  });

  app.post('/api/social/report', requireAuth, rateLimitMiddleware('report', 5, 60000), (req, res) => {
    const { targetUsername, reason, details } = req.body ?? {};
    if (typeof targetUsername !== 'string' || typeof reason !== 'string' || reason.trim().length < 3) {
      res.status(400).json({ error: 'Target username and reason are required.' });
      return;
    }
    const target = db
      .prepare(`SELECT id FROM users WHERE username = ? AND deleted_at IS NULL`)
      .get(targetUsername.trim()) as { id: string } | undefined;
    if (!target || target.id === req.authUser!.id) {
      res.status(404).json({ error: 'Reported player not found.' });
      return;
    }
    const safeDetails = typeof details === 'string' ? details.trim().slice(0, 400) : '';
    db.prepare(
      `INSERT INTO reports (id, reporter_id, target_user_id, reason, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      `rep_${crypto.randomUUID().slice(0, 10)}`,
      req.authUser!.id,
      target.id,
      reason.trim().slice(0, 80),
      safeDetails,
      new Date().toISOString()
    );
    res.status(201).json({ ok: true });
  });

  // Owner-only management & security endpoints (strictly server-gated)
  app.get('/api/owner/overview', requireAuth, requireOwner, (_req, res) => {
    const logs = db
      .prepare(`SELECT id, event_type, severity, user_id, details_json, created_at FROM security_logs ORDER BY created_at DESC LIMIT 40`)
      .all();
    const anomalies = db
      .prepare(
        `SELECT a.id, u.username, a.match_id, a.flag_type, a.details_json, a.reviewed, a.created_at
         FROM anomaly_flags a
         JOIN users u ON u.id = a.user_id
         ORDER BY a.created_at DESC LIMIT 30`
      )
      .all();
    const reports = db
      .prepare(
        `SELECT r.id, rep.username AS reporter, tgt.username AS target, r.reason, r.details, r.status, r.created_at
         FROM reports r
         JOIN users rep ON rep.id = r.reporter_id
         JOIN users tgt ON tgt.id = r.target_user_id
         ORDER BY r.created_at DESC LIMIT 30`
      )
      .all();
    const userCount = (db.prepare(`SELECT COUNT(*) AS c FROM users WHERE deleted_at IS NULL`).get() as { c: number }).c;
    const matchCount = (db.prepare(`SELECT COUNT(*) AS c FROM matches`).get() as { c: number }).c;

    res.json({ logs, anomalies, reports, userCount, matchCount });
  });

  app.post('/api/owner/run-audit', requireAuth, requireOwner, async (_req, res) => {
    const results = await runLiveSecurityAudit(`http://127.0.0.1:${PORT}`);
    res.json({ results });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global safe error handler (never expose internal stack traces)
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    logSecurityEvent('unhandled_server_error', 'HIGH', null, null, {
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    res.status(500).json({ error: 'An internal server error occurred.' });
  });

  const httpServer = http.createServer(app);
  attachMultiplayerServer(httpServer);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, HOST, () => {
    console.log(`LAST WHISPER server running on http://${HOST}:${PORT}`);
  });
}

bootstrap();
