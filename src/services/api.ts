import type {
  InventoryEntry,
  MatchHistoryRecord,
  PlayerSettings,
  PublicProfile,
  SecurityAuditCheckResult,
  StoreItem,
  TransactionRecord,
} from '../../shared/types.ts';

let memoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  memoryToken = token;
}

export function getAuthToken(): string | null {
  return memoryToken;
}

async function requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string> | undefined),
  };
  if (memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }
  const res = await fetch(path, { ...init, headers });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  getBootstrapStatus: () =>
    requestJson<{ ownerClaimed: boolean; requiresEnvPasscode: boolean }>('/api/auth/bootstrap-status'),

  claimOwner: (payload: { username: string; password: string; passcode?: string }) =>
    requestJson<{ token: string; recoveryCode: string; profile: PublicProfile }>('/api/auth/claim-owner', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  register: (payload: { username: string; email?: string; password: string }) =>
    requestJson<{ token: string; recoveryCode: string; profile: PublicProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { username: string; password: string }) =>
    requestJson<{ token: string; profile: PublicProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  recoverAccount: (payload: { username: string; recoveryCode: string; newPassword: string }) =>
    requestJson<{ token: string; recoveryCode: string; profile: PublicProfile }>('/api/auth/recover', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getMyProfile: () =>
    requestJson<{
      profile: PublicProfile;
      inventory: InventoryEntry[];
      transactions: TransactionRecord[];
      matchHistory: MatchHistoryRecord[];
      blockedUsers: Array<{ id: string; username: string }>;
    }>('/api/profile/me'),

  updateSettings: (settings: PlayerSettings) =>
    requestJson<{ profile: PublicProfile }>('/api/profile/settings', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    }),

  equipItem: (itemId: string) =>
    requestJson<{ profile: PublicProfile }>('/api/profile/equip', {
      method: 'POST',
      body: JSON.stringify({ itemId }),
    }),

  deleteMyAccount: () => requestJson<{ ok: boolean }>('/api/profile/me', { method: 'DELETE' }),

  getCatalog: () => requestJson<{ items: StoreItem[] }>('/api/store/catalog'),

  purchaseItem: (itemId: string, idempotencyKey: string) =>
    requestJson<{
      ok: boolean;
      duplicate: boolean;
      balanceAfter: number;
      profile: PublicProfile;
      inventory: InventoryEntry[];
      transactions: TransactionRecord[];
    }>('/api/store/purchase', {
      method: 'POST',
      body: JSON.stringify({ itemId, idempotencyKey }),
    }),

  getRankings: () =>
    requestJson<{
      rankings: Array<{
        position: number;
        username: string;
        rankTier: string;
        rankPoints: number;
        matchesWon: number;
        matchesPlayed: number;
        objectivesCompleted: number;
      }>;
    }>('/api/rankings'),

  blockPlayer: (username: string) =>
    requestJson<{ ok: boolean }>('/api/social/block', {
      method: 'POST',
      body: JSON.stringify({ username }),
    }),

  unblockPlayer: (targetUserId: string) =>
    requestJson<{ ok: boolean }>(`/api/social/block/${encodeURIComponent(targetUserId)}`, {
      method: 'DELETE',
    }),

  reportPlayer: (payload: { targetUsername: string; reason: string; details?: string }) =>
    requestJson<{ ok: boolean }>('/api/social/report', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getOwnerOverview: () =>
    requestJson<{
      logs: Array<{ id: string; event_type: string; severity: string; user_id: string | null; details_json: string; created_at: string }>;
      anomalies: Array<{ id: string; username: string; match_id: string | null; flag_type: string; details_json: string; created_at: string }>;
      reports: Array<{ id: string; reporter: string; target: string; reason: string; details: string; status: string; created_at: string }>;
      userCount: number;
      matchCount: number;
    }>('/api/owner/overview'),

  runOwnerAudit: () =>
    requestJson<{ results: SecurityAuditCheckResult[] }>('/api/owner/run-audit', {
      method: 'POST',
    }),
};
