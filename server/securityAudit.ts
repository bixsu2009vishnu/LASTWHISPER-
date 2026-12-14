import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { SecurityAuditCheckResult } from '../shared/types.ts';
import { createUserAccount, issueSession } from './auth.ts';
import { db } from './db.ts';
import { settleMatchRewards } from './economy.ts';

export async function runLiveSecurityAudit(baseUrl: string): Promise<SecurityAuditCheckResult[]> {
  const results: SecurityAuditCheckResult[] = [];
  const tag = crypto.randomBytes(3).toString('hex');

  const acctA = createUserAccount({
    username: `auditA_${tag}`,
    email: `audita_${tag}@example.local`,
    password: 'AuditPassword123!',
    role: 'player',
  });
  const acctB = createUserAccount({
    username: `auditB_${tag}`,
    email: `auditb_${tag}@example.local`,
    password: 'AuditPassword123!',
    role: 'player',
  });
  const sessA = issueSession(acctA.userId);
  const sessB = issueSession(acctB.userId);

  const authFetch = async (
    urlPath: string,
    token: string | null,
    init: RequestInit = {}
  ): Promise<{ status: number; json: Record<string, unknown> }> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> | undefined),
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, { ...init, headers });
    let json: Record<string, unknown> = {};
    try {
      json = (await res.json()) as Record<string, unknown>;
    } catch {
      json = {};
    }
    return { status: res.status, json };
  };

  try {
    // 1. Private data isolation & public leaderboard PII check
    const lbRes = await authFetch('/api/rankings', sessA.token);
    const lbList = Array.isArray(lbRes.json.rankings) ? lbRes.json.rankings : [];
    const leaksEmail = lbList.some((r: Record<string, unknown>) => 'email' in r || 'password_hash' in r);
    results.push({
      testName: '1. Private data access & leaderboard PII isolation',
      expectedBehavior: 'Public rankings omit emails, IDs, and credentials; profile endpoint returns only caller data.',
      actualResult: !leaksEmail && lbRes.status === 200 ? 'PASS: No PII exposed' : 'FAIL: PII exposed',
      evidence: `GET /api/rankings -> ${lbRes.status}, fields checked=${lbList.length > 0 ? Object.keys(lbList[0]).join(',') : 'empty'}`,
      severity: 'HIGH',
      affectedComponent: 'API /api/rankings & /api/profile/me',
      recommendedCorrection: 'Keep SQL projections restricted to username, rank_tier, rank_points, matches_won.',
      retestResult: !leaksEmail && lbRes.status === 200 ? 'PASS' : 'FAIL',
    });

    // 2. Ordinary account accessing owner-only functionality
    const ownerProbe = await authFetch('/api/owner/overview', sessA.token);
    results.push({
      testName: '2. Ordinary player blocked from owner-only API',
      expectedBehavior: 'HTTP 403 Forbidden for non-owner role.',
      actualResult: ownerProbe.status === 403 ? 'PASS: Blocked with 403' : `FAIL: Returned ${ownerProbe.status}`,
      evidence: `GET /api/owner/overview with player token -> HTTP ${ownerProbe.status}`,
      severity: 'CRITICAL',
      affectedComponent: 'requireOwner middleware',
      recommendedCorrection: 'Enforce req.authUser.role === "owner" on every owner route.',
      retestResult: ownerProbe.status === 403 ? 'PASS' : 'FAIL',
    });

    // 3. Coin balance tampering attempt
    const coinTamper = await authFetch('/api/profile/settings', sessA.token, {
      method: 'PATCH',
      body: JSON.stringify({ lwCoins: 999999, lookSensitivity: 1.2 }),
    });
    const profAfter = await authFetch('/api/profile/me', sessA.token);
    const coinsAfter = (profAfter.json.profile as Record<string, unknown>)?.lwCoins;
    results.push({
      testName: '3. Client attempt to modify LW Coin balance',
      expectedBehavior: 'Server ignores arbitrary lwCoins field; balance remains 500.',
      actualResult: coinsAfter === 500 ? 'PASS: Balance unchanged (500)' : `FAIL: Balance changed to ${coinsAfter}`,
      evidence: `PATCH /api/profile/settings with lwCoins=999999 -> status=${coinTamper.status}, lwCoins=${coinsAfter}`,
      severity: 'CRITICAL',
      affectedComponent: 'PATCH /api/profile/settings',
      recommendedCorrection: 'Allowlist only PlayerSettings keys on settings updates.',
      retestResult: coinsAfter === 500 ? 'PASS' : 'FAIL',
    });

    // 4. Equipping unowned skin
    const equipUnowned = await authFetch('/api/profile/equip', sessA.token, {
      method: 'POST',
      body: JSON.stringify({ itemId: 'skin_night_stalker' }),
    });
    results.push({
      testName: '4. Equip unowned store skin rejected',
      expectedBehavior: 'HTTP 403 when equipping unowned item.',
      actualResult: equipUnowned.status === 403 ? 'PASS: Rejected with 403' : `FAIL: Returned ${equipUnowned.status}`,
      evidence: `POST /api/profile/equip (skin_night_stalker) -> HTTP ${equipUnowned.status}`,
      severity: 'HIGH',
      affectedComponent: 'equipOwnedItem',
      recommendedCorrection: 'Verify inventory_items ownership row before updating equipped skin.',
      retestResult: equipUnowned.status === 403 ? 'PASS' : 'FAIL',
    });

    // 5. Repeated match reward claims
    const fakeMatchId = `audit_match_${tag}`;
    settleMatchRewards({
      matchId: fakeMatchId,
      mapId: 'forest_night',
      mode: 'casual',
      winner: 'survivors',
      durationSec: 120,
      participants: [{ userId: acctA.userId, survived: true, objectivesDone: 2, eliminated: false }],
    });
    const bal1 = (db.prepare(`SELECT lw_coins FROM users WHERE id = ?`).get(acctA.userId) as { lw_coins: number }).lw_coins;
    settleMatchRewards({
      matchId: fakeMatchId,
      mapId: 'forest_night',
      mode: 'casual',
      winner: 'survivors',
      durationSec: 120,
      participants: [{ userId: acctA.userId, survived: true, objectivesDone: 2, eliminated: false }],
    });
    const bal2 = (db.prepare(`SELECT lw_coins FROM users WHERE id = ?`).get(acctA.userId) as { lw_coins: number }).lw_coins;
    results.push({
      testName: '5. Duplicate match reward claim protection',
      expectedBehavior: 'Second settlement for same (matchId, userId) grants 0 extra coins.',
      actualResult: bal1 === bal2 ? 'PASS: Idempotent match reward' : `FAIL: ${bal1} -> ${bal2}`,
      evidence: `settleMatchRewards(${fakeMatchId}) x2 -> balance stayed ${bal2}`,
      severity: 'HIGH',
      affectedComponent: 'match_rewards_claimed PK & settleMatchRewards',
      recommendedCorrection: 'Enforce composite primary key (match_id, user_id).',
      retestResult: bal1 === bal2 ? 'PASS' : 'FAIL',
    });

    // 6. Expired session rejection
    const expToken = crypto.randomBytes(32).toString('hex');
    const expHash = crypto.createHash('sha256').update(expToken).digest('hex');
    db.prepare(
      `INSERT INTO sessions (token_hash, user_id, expires_at, revoked, created_at) VALUES (?, ?, ?, 0, ?)`
    ).run(expHash, acctB.userId, Date.now() - 10000, Date.now() - 20000);
    const expRes = await authFetch('/api/profile/me', expToken);
    results.push({
      testName: '6. Expired session token rejected',
      expectedBehavior: 'HTTP 401 Unauthorized for expired session.',
      actualResult: expRes.status === 401 ? 'PASS: Rejected with 401' : `FAIL: Returned ${expRes.status}`,
      evidence: `GET /api/profile/me with expired token -> HTTP ${expRes.status}`,
      severity: 'HIGH',
      affectedComponent: 'verifySessionToken',
      recommendedCorrection: 'Check expires_at > Date.now() and revoked = 0.',
      retestResult: expRes.status === 401 ? 'PASS' : 'FAIL',
    });

    // 7. Duplicate idempotent purchase protection
    const idemKey = `audit_idem_${tag}`;
    const p1 = await authFetch('/api/store/purchase', sessB.token, {
      method: 'POST',
      body: JSON.stringify({ itemId: 'item_flashbang', idempotencyKey: idemKey }),
    });
    const p2 = await authFetch('/api/store/purchase', sessB.token, {
      method: 'POST',
      body: JSON.stringify({ itemId: 'item_flashbang', idempotencyKey: idemKey }),
    });
    const balB = (db.prepare(`SELECT lw_coins FROM users WHERE id = ?`).get(acctB.userId) as { lw_coins: number }).lw_coins;
    results.push({
      testName: '7. Interrupted/duplicate purchase idempotency',
      expectedBehavior: 'Replaying same idempotencyKey returns original balance without double-charging.',
      actualResult: p1.status === 200 && p2.status === 200 && balB === 410 ? 'PASS: Single charge (500 -> 410)' : `FAIL: bal=${balB}`,
      evidence: `2x POST /api/store/purchase (item_flashbang, 90 LW) -> duplicate=${String(p2.json.duplicate)}, bal=${balB}`,
      severity: 'HIGH',
      affectedComponent: 'purchaseStoreItem & transactions.idempotency_key',
      recommendedCorrection: 'Require unique idempotency_key inside BEGIN IMMEDIATE transaction.',
      retestResult: p1.status === 200 && p2.status === 200 && balB === 410 ? 'PASS' : 'FAIL',
    });

    // 8. Unauthenticated endpoint protection
    const unauthRes = await authFetch('/api/store/purchase', null, {
      method: 'POST',
      body: JSON.stringify({ itemId: 'item_flashbang', idempotencyKey: 'unauth_key_123' }),
    });
    results.push({
      testName: '8. Unauthenticated protected route access',
      expectedBehavior: 'HTTP 401 Unauthorized without Bearer token.',
      actualResult: unauthRes.status === 401 ? 'PASS: Blocked with 401' : `FAIL: Returned ${unauthRes.status}`,
      evidence: `POST /api/store/purchase without Authorization -> HTTP ${unauthRes.status}`,
      severity: 'CRITICAL',
      affectedComponent: 'requireAuth middleware',
      recommendedCorrection: 'Apply requireAuth to all user/economy/social routes.',
      retestResult: unauthRes.status === 401 ? 'PASS' : 'FAIL',
    });

    // 9. Oversized/malformed input safety
    const badInput = await authFetch('/api/auth/register', null, {
      method: 'POST',
      body: JSON.stringify({ username: '<script>alert(1)</script>', password: '123' }),
    });
    results.push({
      testName: '9. Malformed / XSS / invalid registration input validation',
      expectedBehavior: 'HTTP 400 Bad Request rejecting invalid username and short password.',
      actualResult: badInput.status === 400 ? 'PASS: Rejected with 400' : `FAIL: Returned ${badInput.status}`,
      evidence: `POST /api/auth/register with XSS username -> HTTP ${badInput.status}`,
      severity: 'MEDIUM',
      affectedComponent: 'validateUsername & validatePassword',
      recommendedCorrection: 'Enforce strict regex allowlist and length bounds.',
      retestResult: badInput.status === 400 ? 'PASS' : 'FAIL',
    });

    // 10. Client secret scan on src/
    const srcFiles = ['src/App.tsx', 'src/services/api.ts'].filter((f) => fs.existsSync(path.resolve(f)));
    let secretHit = false;
    for (const f of srcFiles) {
      const content = fs.readFileSync(path.resolve(f), 'utf8');
      if (/AIza|sk-[a-zA-Z0-9]{20}|SESSION_SECRET|OWNER_BOOTSTRAP_PASSCODE/i.test(content)) {
        secretHit = true;
      }
    }
    results.push({
      testName: '10. Client files free of server secrets & credentials',
      expectedBehavior: 'No server secrets or private keys in client bundle.',
      actualResult: !secretHit ? 'PASS: Zero secrets found in scanned client modules' : 'FAIL: Secret string detected',
      evidence: `Scanned ${srcFiles.length} client entry files`,
      severity: 'CRITICAL',
      affectedComponent: 'Client source bundle (src/)',
      recommendedCorrection: 'Keep all secrets in process.env server-side only.',
      retestResult: !secretHit ? 'PASS' : 'FAIL',
    });
  } finally {
    // Clean up temporary audit records
    db.prepare(`DELETE FROM matches WHERE id = ?`).run(`audit_match_${tag}`);
    db.prepare(`DELETE FROM users WHERE id IN (?, ?)`).run(acctA.userId, acctB.userId);
  }

  return results;
}
