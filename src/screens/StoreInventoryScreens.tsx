import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Maximize,
  Package,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Trash2,
  Trophy,
} from 'lucide-react';
import { MAPS } from '../../shared/maps.ts';
import type {
  InventoryEntry,
  MatchHistoryRecord,
  PlayerSettings,
  PublicProfile,
  SecurityAuditCheckResult,
  StoreItem,
  TransactionRecord,
} from '../../shared/types.ts';
import { api } from '../services/api.ts';

interface StoreViewProps {
  profile: PublicProfile;
  inventory: InventoryEntry[];
  onUpdated: (profile: PublicProfile, inventory: InventoryEntry[]) => void;
}

export const StoreScreen: React.FC<StoreViewProps> = ({ profile, inventory, onUpdated }) => {
  const [catalog, setCatalog] = useState<StoreItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    api.getCatalog().then((res) => setCatalog(res.items)).catch(() => {});
  }, []);

  const ownedIds = new Set(inventory.filter((i) => i.quantity > 0).map((i) => i.itemId));

  const buy = async (item: StoreItem) => {
    setBusyId(item.id);
    setFeedback(null);
    const idempotencyKey = `ui_${item.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    try {
      const res = await api.purchaseItem(item.id, idempotencyKey);
      onUpdated(res.profile, res.inventory);
      setFeedback(`Transaction confirmed for ${item.name}. Balance: ${res.balanceAfter} LW.`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Purchase failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#181B1F] border border-[#2C3138] rounded-lg p-4">
        <div>
          <h1 className="font-display text-2xl font-bold">Supply Store & Coin Exchange</h1>
          <p className="text-xs text-[#9AA1A9]">
            All balances, ownership checks, and XP-to-LW Coin conversions are validated atomically on the server.
          </p>
        </div>
        <div className="flex items-center gap-4 font-mono-tabular text-sm">
          <span className="text-[#3FA36C] font-semibold flex items-center gap-1.5">
            <Coins className="w-4 h-4" />
            {profile.lwCoins} LW Coins
          </span>
          <span className="text-[#CBD2D9]">{profile.xp} XP</span>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-md bg-[#1B221E] border border-[#3FA36C] text-xs text-[#E6E9EC]">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {catalog.map((item) => {
          const isPermanent = item.category === 'skin' || item.category === 'upgrade';
          const alreadyOwned = isPermanent && ownedIds.has(item.id);
          return (
            <div
              key={item.id}
              className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="text-[11px] text-[#9AA1A9] capitalize">
                  {item.category}
                  {item.statNote ? ` · ${item.statNote}` : ''}
                </div>
                <h3 className="font-display text-lg font-bold text-[#E6E9EC] mt-1">{item.name}</h3>
                <p className="text-xs text-[#9AA1A9] mt-1 leading-relaxed">{item.description}</p>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-[#262B31]">
                <span className="font-mono-tabular text-xs font-semibold text-[#3FA36C]">
                  {item.category === 'exchange' ? `${item.xpCost} XP` : `${item.priceCoins} LW`}
                </span>
                <button
                  type="button"
                  disabled={alreadyOwned || busyId === item.id}
                  onClick={() => buy(item)}
                  className="px-3 py-1.5 rounded bg-[#3FA36C] text-[#0E1310] text-xs font-semibold disabled:bg-[#23282E] disabled:text-[#8A929A]"
                >
                  {alreadyOwned
                    ? 'Owned'
                    : busyId === item.id
                      ? 'Processing...'
                      : item.category === 'exchange'
                        ? 'Convert XP'
                        : 'Acquire'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

interface InventoryViewProps {
  profile: PublicProfile;
  inventory: InventoryEntry[];
  onProfileChange: (p: PublicProfile) => void;
}

export const InventoryScreen: React.FC<InventoryViewProps> = ({
  profile,
  inventory,
  onProfileChange,
}) => {
  const [catalog, setCatalog] = useState<StoreItem[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    api.getCatalog().then((res) => setCatalog(res.items)).catch(() => {});
  }, []);

  const catalogMap = new Map(catalog.map((c) => [c.id, c]));

  const equip = async (itemId: string) => {
    try {
      const res = await api.equipItem(itemId);
      onProfileChange(res.profile);
      setMsg('Loadout updated.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Unable to equip item.');
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-4 flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Package className="w-5 h-5 text-[#3FA36C]" />
            Survivor Inventory & Lobby Upgrades
          </h1>
          <p className="text-xs text-[#9AA1A9] mt-0.5">
            Equipped skin: {profile.selectedSkin} · Equipped upgrade: {profile.selectedWeaponUpgrade}
          </p>
        </div>
      </div>

      {msg && <p className="text-xs text-[#3FA36C]">{msg}</p>}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {inventory.map((entry) => {
          const meta = catalogMap.get(entry.itemId);
          const isEquipped =
            profile.selectedSkin === entry.itemId || profile.selectedWeaponUpgrade === entry.itemId;
          return (
            <div
              key={entry.itemId}
              className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="text-[11px] text-[#9AA1A9] capitalize">
                  {entry.itemType} · Qty {entry.quantity}
                </div>
                <h3 className="font-display text-lg font-bold text-[#E6E9EC] mt-1">
                  {meta?.name || entry.itemId}
                </h3>
                <p className="text-xs text-[#9AA1A9] mt-1">{meta?.description}</p>
              </div>
              {entry.itemType !== 'consumable' && (
                <button
                  type="button"
                  disabled={isEquipped}
                  onClick={() => equip(entry.itemId)}
                  className="py-1.5 px-3 rounded bg-[#202429] border border-[#3FA36C]/60 text-xs font-semibold text-[#E6E9EC] disabled:bg-[#2B7A4F]"
                >
                  {isEquipped ? 'Equipped' : 'Equip'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const RankingScreen: React.FC = () => {
  const [rows, setRows] = useState<
    Array<{
      position: number;
      username: string;
      rankTier: string;
      rankPoints: number;
      matchesWon: number;
      matchesPlayed: number;
      objectivesCompleted: number;
    }>
  >([]);

  useEffect(() => {
    api.getRankings().then((res) => setRows(res.rankings)).catch(() => {});
  }, []);

  return (
    <div className="max-w-5xl mx-auto bg-[#181B1F] border border-[#2C3138] rounded-lg p-5">
      <div className="flex items-center justify-between pb-4 border-b border-[#262B31]">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Trophy className="w-5 h-5 text-[#3FA36C]" />
            Global Survival Rankings
          </h1>
          <p className="text-xs text-[#9AA1A9] mt-0.5">
            Privacy-safe standings: only public callsigns, tiers, and match counts are shown.
          </p>
        </div>
      </div>

      <div className="overflow-x-auto mt-3">
        <table className="w-full text-left text-xs">
          <thead className="text-[#9AA1A9] border-b border-[#262B31]">
            <tr>
              <th className="py-2 pr-4">Rank</th>
              <th className="py-2 pr-4">Callsign</th>
              <th className="py-2 pr-4">Tier</th>
              <th className="py-2 pr-4">Points</th>
              <th className="py-2 pr-4">Wins / Matches</th>
              <th className="py-2">Tasks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#22272D] font-mono-tabular">
            {rows.map((r) => (
              <tr key={r.username}>
                <td className="py-2.5 pr-4 text-[#9AA1A9]">#{r.position}</td>
                <td className="py-2.5 pr-4 font-sans font-medium text-[#E6E9EC]">{r.username}</td>
                <td className="py-2.5 pr-4 text-[#3FA36C]">{r.rankTier}</td>
                <td className="py-2.5 pr-4">{r.rankPoints}</td>
                <td className="py-2.5 pr-4">
                  {r.matchesWon} / {r.matchesPlayed}
                </td>
                <td className="py-2.5">{r.objectivesCompleted}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

interface ProfileViewProps {
  profile: PublicProfile;
  matchHistory: MatchHistoryRecord[];
  transactions: TransactionRecord[];
  blockedUsers: Array<{ id: string; username: string }>;
  onLogout: () => void;
  onRefresh: () => void;
}

export const ProfileScreen: React.FC<ProfileViewProps> = ({
  profile,
  matchHistory,
  transactions,
  blockedUsers,
  onLogout,
  onRefresh,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5">
      <div className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-bold">{profile.username}</h1>
            <p className="text-xs text-[#9AA1A9]">
              {profile.rankTier} · {profile.rankPoints} RP · {profile.lwCoins} LW Coins
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="px-3 py-1.5 rounded bg-[#202429] border border-[#323840] text-xs font-medium"
          >
            Log Out
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#262B31] text-center">
          <div className="bg-[#121518] p-2.5 rounded border border-[#242930]">
            <div className="text-[11px] text-[#9AA1A9]">Matches</div>
            <div className="font-mono-tabular text-lg font-bold">{profile.matchesPlayed}</div>
          </div>
          <div className="bg-[#121518] p-2.5 rounded border border-[#242930]">
            <div className="text-[11px] text-[#9AA1A9]">Escapes</div>
            <div className="font-mono-tabular text-lg font-bold text-[#3FA36C]">{profile.matchesWon}</div>
          </div>
          <div className="bg-[#121518] p-2.5 rounded border border-[#242930]">
            <div className="text-[11px] text-[#9AA1A9]">Tasks</div>
            <div className="font-mono-tabular text-lg font-bold">{profile.objectivesCompleted}</div>
          </div>
          <div className="bg-[#121518] p-2.5 rounded border border-[#242930]">
            <div className="text-[11px] text-[#9AA1A9]">XP</div>
            <div className="font-mono-tabular text-lg font-bold">{profile.xp}</div>
          </div>
        </div>

        <div className="pt-3 border-t border-[#262B31] text-xs text-[#9AA1A9] space-y-2">
          <h3 className="font-semibold text-[#E6E9EC]">Privacy & Data Controls</h3>
          <p>
            LAST WHISPER stores only your callsign, encrypted password hash, match statistics,
            inventory, and preferences. Location, contacts, and background recordings are never collected.
          </p>
          {blockedUsers.length > 0 && (
            <div className="space-y-1">
              <div className="text-[#CBD2D9] font-medium">Blocked Players</div>
              {blockedUsers.map((b) => (
                <div key={b.id} className="flex items-center justify-between bg-[#121518] px-2.5 py-1.5 rounded">
                  <span>{b.username}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.unblockPlayer(b.id);
                      onRefresh();
                    }}
                    className="text-[#3FA36C]"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          )}

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="mt-2 px-3 py-1.5 rounded bg-[#2B191B] border border-[#5E2D31] text-[#F2B8B8] flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Account
            </button>
          ) : (
            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  await api.deleteMyAccount();
                  onLogout();
                }}
                className="px-3 py-1.5 rounded bg-[#C94A4A] text-white font-semibold"
              >
                Confirm Permanent Account Deletion
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-3 py-1.5 rounded bg-[#202429]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-5 space-y-4">
        <h2 className="font-display text-xl font-bold">Match History & Ledger</h2>
        <div className="space-y-2 max-h-56 overflow-y-auto text-xs">
          {matchHistory.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between bg-[#121518] border border-[#242930] rounded p-2.5"
            >
              <div>
                <div className="font-medium text-[#E6E9EC]">
                  {MAPS[m.mapId]?.name || m.mapId} ({m.mode})
                </div>
                <div className="text-[#9AA1A9]">
                  {m.survived ? 'Escaped' : m.winner === 'survivors' ? 'Team Victory' : 'Eliminated'} ·{' '}
                  {m.durationSec}s
                </div>
              </div>
              <div className="font-mono-tabular text-right">
                <div className="text-[#3FA36C]">+{m.coinsEarned} LW</div>
                <div className="text-[#9AA1A9]">
                  +{m.xpEarned} XP ({m.rankDelta >= 0 ? `+${m.rankDelta}` : m.rankDelta} RP)
                </div>
              </div>
            </div>
          ))}
          {matchHistory.length === 0 && <p className="text-[#788089]">No matches recorded yet.</p>}
        </div>

        <h3 className="font-display text-lg font-bold pt-2 border-t border-[#262B31]">
          Recent Economy Transactions
        </h3>
        <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs font-mono-tabular">
          {transactions.map((t) => (
            <div key={t.id} className="flex items-center justify-between text-[#CBD2D9]">
              <span>
                {t.type} · {String(t.metadata.itemId || t.metadata.mapId || '')}
              </span>
              <span className={t.amount >= 0 ? 'text-[#3FA36C]' : 'text-[#E08A8A]'}>
                {t.amount >= 0 ? `+${t.amount}` : t.amount} LW (Bal: {t.balanceAfter})
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

interface SettingsViewProps {
  settings: PlayerSettings;
  onSave: (next: PlayerSettings) => Promise<void>;
}

export const SettingsScreen: React.FC<SettingsViewProps> = ({ settings, onSave }) => {
  const [draft, setDraft] = useState<PlayerSettings>(settings);
  const [saved, setSaved] = useState(false);

  const commit = async () => {
    await onSave(draft);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const requestLandscapeFullscreen = async () => {
    try {
      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      const orient = screen.orientation as unknown as { lock?: (mode: string) => Promise<void> };
      if (orient?.lock) {
        await orient.lock('landscape').catch(() => {});
      }
    } catch {
      // Ignore unsupported orientation lock
    }
  };

  return (
    <div className="max-w-4xl mx-auto bg-[#181B1F] border border-[#2C3138] rounded-lg p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#262B31]">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <Sliders className="w-5 h-5 text-[#3FA36C]" />
            Gameplay, Graphics, Controls & Audio Settings
          </h1>
          <p className="text-xs text-[#9AA1A9]">
            Recommended for low-end mobile devices: Low/Medium graphics with 0.75–0.90 resolution scaling.
          </p>
        </div>
        <button
          type="button"
          onClick={requestLandscapeFullscreen}
          className="px-3 py-1.5 rounded bg-[#202429] border border-[#323840] text-xs font-medium flex items-center gap-1.5"
        >
          <Maximize className="w-3.5 h-3.5 text-[#3FA36C]" />
          Landscape Immersive Mode
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
        <div className="space-y-4">
          <h3 className="font-semibold text-sm text-[#E6E9EC]">Camera & Graphics</h3>
          <div>
            <div className="flex justify-between mb-1">
              <span>Look Sensitivity</span>
              <span className="font-mono-tabular">{draft.lookSensitivity.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.3}
              max={2.5}
              step={0.05}
              value={draft.lookSensitivity}
              onChange={(e) => setDraft({ ...draft, lookSensitivity: Number(e.target.value) })}
              className="w-full accent-[#3FA36C]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1 text-[#CBD2D9]">Camera Mode</label>
              <select
                value={draft.cameraMode}
                onChange={(e) => setDraft({ ...draft, cameraMode: e.target.value as 'fpp' | 'tpp' })}
                className="w-full bg-[#111315] border border-[#2C3138] rounded px-2.5 py-2"
              >
                <option value="fpp">First-Person (FPP)</option>
                <option value="tpp">Third-Person (TPP)</option>
              </select>
            </div>
            <div>
              <label className="block mb-1 text-[#CBD2D9]">Graphics Preset</label>
              <select
                value={draft.graphicsQuality}
                onChange={(e) =>
                  setDraft({ ...draft, graphicsQuality: e.target.value as 'low' | 'medium' | 'high' })
                }
                className="w-full bg-[#111315] border border-[#2C3138] rounded px-2.5 py-2"
              >
                <option value="low">Low (Battery & Low-End)</option>
                <option value="medium">Medium (Balanced)</option>
                <option value="high">High (Shadows & AA)</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span>Resolution Scaling</span>
              <span className="font-mono-tabular">{Math.round(draft.resolutionScale * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.0}
              step={0.05}
              value={draft.resolutionScale}
              onChange={(e) => setDraft({ ...draft, resolutionScale: Number(e.target.value) })}
              className="w-full accent-[#3FA36C]"
            />
          </div>

          <h3 className="font-semibold text-sm text-[#E6E9EC] pt-2">Touch Control Layout</h3>
          <div>
            <div className="flex justify-between mb-1">
              <span>Joystick Scale</span>
              <span className="font-mono-tabular">{draft.controlLayout.joystickSize.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.8}
              max={1.4}
              step={0.05}
              value={draft.controlLayout.joystickSize}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  controlLayout: { ...draft.controlLayout, joystickSize: Number(e.target.value) },
                })
              }
              className="w-full accent-[#3FA36C]"
            />
          </div>
          <div>
            <div className="flex justify-between mb-1">
              <span>Action Button Scale</span>
              <span className="font-mono-tabular">{draft.controlLayout.buttonScale.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.8}
              max={1.35}
              step={0.05}
              value={draft.controlLayout.buttonScale}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  controlLayout: { ...draft.controlLayout, buttonScale: Number(e.target.value) },
                })
              }
              className="w-full accent-[#3FA36C]"
            />
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={draft.controlLayout.swapJoysticks}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  controlLayout: { ...draft.controlLayout, swapJoysticks: e.target.checked },
                })
              }
              className="accent-[#3FA36C]"
            />
            <span>Swap Left Move / Right Look Joysticks</span>
          </label>
        </div>

        <div className="space-y-4">
          <h3 className="font-semibold text-sm text-[#E6E9EC]">Audio Channels</h3>
          {(
            [
              ['masterVolume', 'Master Volume'],
              ['musicVolume', 'Music & Ambience'],
              ['effectsVolume', 'Sound Effects'],
              ['voiceVolume', 'Team Voice Chat'],
            ] as const
          ).map(([field, label]) => (
            <div key={field}>
              <div className="flex justify-between mb-1">
                <span>{label}</span>
                <span className="font-mono-tabular">{Math.round(draft[field] * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={draft[field]}
                onChange={(e) => setDraft({ ...draft, [field]: Number(e.target.value) })}
                className="w-full accent-[#3FA36C]"
              />
            </div>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t border-[#262B31] flex items-center gap-3">
        <button
          type="button"
          onClick={commit}
          className="px-5 py-2 rounded-md bg-[#3FA36C] text-[#0E1310] text-xs font-semibold"
        >
          Save Preferences
        </button>
        {saved && <span className="text-xs text-[#6FE0A0]">Preferences saved to your profile.</span>}
      </div>
    </div>
  );
};

export const OwnerSecurityConsole: React.FC = () => {
  const [overview, setOverview] = useState<{
    logs: Array<{ id: string; event_type: string; severity: string; created_at: string; details_json: string }>;
    anomalies: Array<{ id: string; username: string; flag_type: string; details_json: string; created_at: string }>;
    reports: Array<{ id: string; reporter: string; target: string; reason: string; created_at: string }>;
    userCount: number;
    matchCount: number;
  } | null>(null);
  const [auditResults, setAuditResults] = useState<SecurityAuditCheckResult[]>([]);
  const [running, setRunning] = useState(false);

  const load = () => {
    api.getOwnerOverview().then(setOverview).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  const runAudit = async () => {
    setRunning(true);
    try {
      const res = await api.runOwnerAudit();
      setAuditResults(res.results);
      load();
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#3FA36C]" />
            Owner Security & Anti-Cheat Console
          </h1>
          <p className="text-xs text-[#9AA1A9]">
            Accessible exclusively to the verified Owner role. Active accounts: {overview?.userCount ?? 0} ·
            Matches logged: {overview?.matchCount ?? 0}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="px-3 py-2 rounded bg-[#202429] border border-[#323840] text-xs font-medium flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            type="button"
            disabled={running}
            onClick={runAudit}
            className="px-4 py-2 rounded bg-[#3FA36C] text-[#0E1310] text-xs font-semibold flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-4 h-4" />
            {running ? 'Running Security Checks...' : 'Run Live Security Audit'}
          </button>
        </div>
      </div>

      {auditResults.length > 0 && (
        <div className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-4 overflow-x-auto">
          <h2 className="font-display text-lg font-bold mb-3">Live Penetration & Validation Results</h2>
          <table className="w-full text-left text-xs">
            <thead className="text-[#9AA1A9] border-b border-[#262B31]">
              <tr>
                <th className="py-2 pr-3">Check</th>
                <th className="py-2 pr-3">Severity</th>
                <th className="py-2 pr-3">Result</th>
                <th className="py-2">Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#22272D]">
              {auditResults.map((r) => (
                <tr key={r.testName}>
                  <td className="py-2 pr-3 font-medium text-[#E6E9EC]">{r.testName}</td>
                  <td className="py-2 pr-3 font-mono-tabular text-[#D8B45E]">{r.severity}</td>
                  <td
                    className={`py-2 pr-3 font-semibold ${
                      r.retestResult === 'PASS' ? 'text-[#3FA36C]' : 'text-[#E08A8A]'
                    }`}
                  >
                    {r.actualResult}
                  </td>
                  <td className="py-2 font-mono-tabular text-[#9AA1A9]">{r.evidence}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
        <div className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-4">
          <h3 className="font-semibold text-sm mb-2">Security Audit Logs</h3>
          <div className="space-y-1.5 max-h-60 overflow-y-auto font-mono-tabular">
            {overview?.logs.map((l) => (
              <div key={l.id} className="bg-[#121518] p-2 rounded border border-[#242930]">
                <div className="text-[#E6E9EC]">
                  [{l.severity}] {l.event_type}
                </div>
                <div className="text-[#9AA1A9] truncate">{l.details_json}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-4">
          <h3 className="font-semibold text-sm mb-2">Anti-Cheat Anomaly Flags</h3>
          <div className="space-y-1.5 max-h-60 overflow-y-auto font-mono-tabular">
            {overview?.anomalies.map((a) => (
              <div key={a.id} className="bg-[#121518] p-2 rounded border border-[#242930]">
                <div className="text-[#D8B45E]">
                  {a.username}: {a.flag_type}
                </div>
                <div className="text-[#9AA1A9] truncate">{a.details_json}</div>
              </div>
            ))}
            {overview?.anomalies.length === 0 && (
              <p className="text-[#788089] font-sans">No movement or economy anomalies flagged.</p>
            )}
          </div>
        </div>

        <div className="bg-[#181B1F] border border-[#2C3138] rounded-lg p-4">
          <h3 className="font-semibold text-sm mb-2">Player Reports</h3>
          <div className="space-y-1.5 max-h-60 overflow-y-auto">
            {overview?.reports.map((r) => (
              <div key={r.id} className="bg-[#121518] p-2 rounded border border-[#242930]">
                <div className="text-[#E6E9EC] font-medium">
                  {r.reporter} → {r.target}
                </div>
                <div className="text-[#9AA1A9]">{r.reason}</div>
              </div>
            ))}
            {overview?.reports.length === 0 && (
              <p className="text-[#788089]">No player abuse reports submitted.</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
