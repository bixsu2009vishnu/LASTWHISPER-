import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Award, Compass, Package, Play, Shield, ShoppingBag, Sliders, User, Users } from 'lucide-react';
import { MAPS } from '../shared/maps.ts';
import type {
  ChatMessage,
  GameMode,
  InventoryEntry,
  MapId,
  MatchHistoryRecord,
  MatchStateSnapshot,
  PlayerSettings,
  PublicProfile,
  TeamState,
  TransactionRecord,
} from '../shared/types.ts';
import { MAP_LOADING_IMAGES } from './assets/mapArt.ts';
import { GameHUD } from './components/GameHUD.tsx';
import { MobileControls } from './components/MobileControls.tsx';
import { ScreenShell, type ScreenRoute } from './components/ScreenShell.tsx';
import { audioEngine } from './game/audio.ts';
import { GameCanvas, type MobileInputState } from './game/GameCanvas.tsx';
import { AuthScreen } from './screens/AuthScreen.tsx';
import { LobbyAndMatchmaking } from './screens/LobbyAndMatchmaking.tsx';
import {
  InventoryScreen,
  OwnerSecurityConsole,
  ProfileScreen,
  RankingScreen,
  SettingsScreen,
  StoreScreen,
} from './screens/StoreInventoryScreens.tsx';
import { api, getAuthToken, setAuthToken } from './services/api.ts';
import { PreMatchVoiceManager } from './services/voiceChat.ts';

export function App() {
  const [route, setRoute] = useState<ScreenRoute>('splash');
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [inventory, setInventory] = useState<InventoryEntry[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [matchHistory, setMatchHistory] = useState<MatchHistoryRecord[]>([]);
  const [blockedUsers, setBlockedUsers] = useState<Array<{ id: string; username: string }>>([]);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);

  const [team, setTeam] = useState<TeamState | null>(null);
  const [pendingInvite, setPendingInvite] = useState<{
    teamCode: string;
    fromUsername: string;
    mapId: MapId;
  } | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [matchSnapshot, setMatchSnapshot] = useState<MatchStateSnapshot | null>(null);
  const [endedSnapshot, setEndedSnapshot] = useState<MatchStateSnapshot | null>(null);
  const [loadingMapId, setLoadingMapId] = useState<MapId>('forest_night');
  const [inMatchSettingsOpen, setInMatchSettingsOpen] = useState(false);

  const [nearbyObjective, setNearbyObjective] = useState<{
    id: string;
    title: string;
    progress: number;
    blockedReason?: string;
  } | null>(null);
  const [hunterDistance, setHunterDistance] = useState(99);

  const [micEnabled, setMicEnabled] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [wsNotice, setWsNotice] = useState<string | null>(null);
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const voiceRef = useRef<PreMatchVoiceManager>(new PreMatchVoiceManager());
  const inputRef = useRef<MobileInputState>({
    moveX: 0,
    moveY: 0,
    lookDeltaX: 0,
    lookDeltaY: 0,
    sprinting: false,
    crouching: false,
    jumpRequested: false,
    interacting: false,
  });

  // Splash auto-advance
  useEffect(() => {
    const t = window.setTimeout(() => {
      setRoute((cur) => (cur === 'splash' ? 'auth' : cur));
    }, 1500);
    return () => clearTimeout(t);
  }, []);

  // Orientation check for mobile landscape recommendation
  useEffect(() => {
    const check = () => {
      setIsPortraitMobile(window.innerHeight > window.innerWidth && window.innerWidth < 768);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const refreshProfileData = useCallback(async () => {
    if (!getAuthToken()) return;
    try {
      const data = await api.getMyProfile();
      setProfile(data.profile);
      setInventory(data.inventory);
      setTransactions(data.transactions);
      setMatchHistory(data.matchHistory);
      setBlockedUsers(data.blockedUsers);
      audioEngine.applyVolumes(data.profile.settings);
    } catch {
      // Ignore transient errors
    }
  }, []);

  const sendWs = useCallback((payload: unknown) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  // WebSocket connection with automatic reconnect while signed in
  useEffect(() => {
    if (!profile) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return;
    }

    let stopped = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const token = getAuthToken();
      if (!token || stopped) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(JSON.stringify({ type: 'auth', token }));
      };

      ws.onmessage = (evt) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(evt.data);
        } catch {
          return;
        }

        if (msg.type === 'team:state') {
          const nextTeam = msg.team as TeamState;
          setTeam(nextTeam);
          if (nextTeam.inQueue) {
            setRoute((cur) => (cur === 'lobby' ? 'matchmaking' : cur));
          }
        } else if (msg.type === 'team:invited') {
          setPendingInvite({
            teamCode: String(msg.teamCode),
            fromUsername: String(msg.fromUsername),
            mapId: (msg.mapId as MapId) || 'forest_night',
          });
        } else if (msg.type === 'team:kicked') {
          setWsNotice(String(msg.reason || 'Removed from team.'));
        } else if (msg.type === 'chat:message') {
          const chat = msg.message as ChatMessage;
          setChatMessages((prev) => [...prev.slice(-60), chat]);
        } else if (msg.type === 'voice:signal') {
          voiceRef.current
            .handleSignal(
              String(msg.fromUserId),
              msg.signal as { sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit },
              (targetUserId, signal) => sendWs({ type: 'voice:signal', targetUserId, signal })
            )
            .catch(() => {});
        } else if (msg.type === 'match:started' || msg.type === 'match:reconnected') {
          const snap = msg.snapshot as MatchStateSnapshot;
          // Stop pre-match voice chat on match start (voice restricted during match)
          voiceRef.current.stopAll();
          setMicEnabled(false);
          setLoadingMapId(snap.mapId);
          setMatchSnapshot(snap);
          setEndedSnapshot(null);
          if (msg.type === 'match:started') {
            setRoute('loading');
            window.setTimeout(() => {
              setRoute('gameplay');
            }, 2200);
          } else {
            setRoute('gameplay');
          }
        } else if (msg.type === 'match:state') {
          const snap = msg.snapshot as MatchStateSnapshot;
          setMatchSnapshot(snap);
        } else if (msg.type === 'match:ended') {
          const snap = msg.snapshot as MatchStateSnapshot;
          setEndedSnapshot(snap);
          setMatchSnapshot(null);
          setRoute('results');
          refreshProfileData();
        } else if (msg.type === 'error' || msg.type === 'notice') {
          setWsNotice(String(msg.error || msg.message || ''));
        }
      };

      ws.onclose = () => {
        if (!stopped && getAuthToken()) {
          reconnectTimer = window.setTimeout(connect, 1800);
        }
      };
    };

    connect();

    return () => {
      stopped = true;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [profile?.id, sendWs, refreshProfileData]);

  const handleToggleMic = async () => {
    setMicError(null);
    if (!micEnabled) {
      const res = await voiceRef.current.requestAndStart(
        (targetUserId, signal) => sendWs({ type: 'voice:signal', targetUserId, signal }),
        (speaking) => sendWs({ type: 'voice:state', speaking, muted: false })
      );
      if (!res.granted) {
        setMicError(res.error || 'Microphone permission denied.');
        return;
      }
      setMicEnabled(true);
      sendWs({ type: 'voice:state', muted: false, speaking: false });
      if (team) {
        for (const m of team.members) {
          if (m.userId !== profile?.id) {
            voiceRef.current.connectPeer(m.userId, true, (targetUserId, signal) =>
              sendWs({ type: 'voice:signal', targetUserId, signal })
            );
          }
        }
      }
    } else {
      voiceRef.current.setMuted(true);
      voiceRef.current.stopAll();
      setMicEnabled(false);
      sendWs({ type: 'voice:state', muted: true, speaking: false });
    }
  };

  const handleLogout = async () => {
    voiceRef.current.stopAll();
    setMicEnabled(false);
    await api.logout().catch(() => {});
    setAuthToken(null);
    setProfile(null);
    setTeam(null);
    setMatchSnapshot(null);
    setRoute('auth');
  };

  const handleSaveSettings = async (next: PlayerSettings) => {
    const res = await api.updateSettings(next);
    setProfile(res.profile);
    audioEngine.applyVolumes(res.profile.settings);
  };

  const navigate = (r: ScreenRoute) => {
    audioEngine.playMenuClick();
    setRoute(r);
  };

  // Portrait Mobile Warning Banner
  const orientationBanner = isPortraitMobile ? (
    <div className="fixed top-0 inset-x-0 z-50 bg-[#232A25] border-b border-[#3FA36C] px-4 py-2 text-xs text-center text-[#E6E9EC]">
      LAST WHISPER is designed for Landscape orientation. Rotate your device sideways for optimal touch controls.
    </div>
  ) : null;

  if (route === 'splash') {
    return (
      <div className="w-full h-full bg-[#111315] flex flex-col items-center justify-center p-6 text-center">
        {orientationBanner}
        <div className="font-display text-5xl sm:text-6xl font-bold tracking-[0.18em] text-[#E6E9EC]">
          LAST WHISPER
        </div>
        <div className="w-44 h-0.5 bg-[#3FA36C] mt-4" />
        <p className="text-xs text-[#9AA1A9] mt-3 tracking-widest uppercase">
          Co-op Survival Horror · Five Sectors
        </p>
      </div>
    );
  }

  if (route === 'loading') {
    const map = MAPS[loadingMapId];
    return (
      <div className="relative w-full h-full bg-[#0E1012] flex flex-col justify-end p-8">
        {orientationBanner}
        <img
          src={MAP_LOADING_IMAGES[loadingMapId]}
          alt={map.name}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-65"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0E1012] via-[#0E1012]/45 to-transparent" />
        <div className="relative z-10 max-w-2xl space-y-2">
          <div className="text-xs font-semibold text-[#6FE0A0] uppercase tracking-wider">
            Deploying · {map.environmentTag}
          </div>
          <h1 className="font-display text-4xl font-bold text-[#E6E9EC]">{map.name}</h1>
          <p className="text-sm text-[#CBD2D9]">{map.description}</p>
          <p className="text-xs text-[#9AA1A9] pt-2">
            Tip: Sprinting and flashlight clicks draw the Hunter. Restore power and complete 2 tasks to unlock the 60-second Anti-Hunter Deterrent.
          </p>
        </div>
      </div>
    );
  }

  if (route === 'gameplay' && matchSnapshot && profile) {
    const me = matchSnapshot.players.find((p) => p.userId === profile.id);
    return (
      <div className="relative w-full h-full bg-[#0D0F11] overflow-hidden">
        {orientationBanner}
        <GameCanvas
          snapshot={matchSnapshot}
          myUserId={profile.id}
          settings={profile.settings}
          inputRef={inputRef}
          onSendMove={(payload) => sendWs({ type: 'match:move', ...payload })}
          onInteractObjective={(objectiveId) => sendWs({ type: 'match:interact', objectiveId })}
          onNearbyObjectiveChange={setNearbyObjective}
          onHunterDistanceChange={setHunterDistance}
        />

        <GameHUD
          snapshot={matchSnapshot}
          myUserId={profile.id}
          settings={profile.settings}
          hunterDistance={hunterDistance}
          chatMessages={chatMessages}
          onSendChat={(text) => sendWs({ type: 'chat:send', channel: 'match', text })}
          onSpectateSwitch={(targetUserId) => sendWs({ type: 'match:spectate_switch', targetUserId })}
          onToggleCameraMode={() => {
            const nextMode = profile.settings.cameraMode === 'fpp' ? 'tpp' : 'fpp';
            handleSaveSettings({ ...profile.settings, cameraMode: nextMode });
          }}
          onOpenSettings={() => setInMatchSettingsOpen(true)}
          onLeaveMatch={() => {
            setMatchSnapshot(null);
            setRoute('lobby');
          }}
        />

        {me && (
          <MobileControls
            me={me}
            settings={profile.settings}
            inputRef={inputRef}
            nearbyObjective={nearbyObjective}
            onToggleFlashlight={() => {
              audioEngine.playFlashlightClick();
              sendWs({ type: 'match:flashlight', on: !me.flashlightOn });
            }}
            onUseEquipment={(kind) => {
              if (kind === 'flashbang') audioEngine.playFlashbangOrStun('flashbang');
              else if (kind === 'stun') audioEngine.playFlashbangOrStun('stun');
              else if (kind === 'fire_anti_hunter' || kind === 'activate_anti_hunter') {
                audioEngine.playFlashbangOrStun('anti_hunter');
              }
              sendWs({ type: 'match:use_equipment', kind });
            }}
            onInteract={(objectiveId) => sendWs({ type: 'match:interact', objectiveId })}
          />
        )}

        {inMatchSettingsOpen && (
          <div className="fixed inset-0 z-40 bg-[#0B0D0F]/85 flex items-center justify-center p-4">
            <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto relative">
              <button
                type="button"
                onClick={() => setInMatchSettingsOpen(false)}
                className="mb-2 px-4 py-1.5 rounded bg-[#202429] border border-[#323840] text-xs font-semibold text-[#E6E9EC]"
              >
                Resume Match
              </button>
              <SettingsScreen
                settings={profile.settings}
                onSave={async (next) => {
                  await handleSaveSettings(next);
                  setInMatchSettingsOpen(false);
                }}
              />
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {orientationBanner}
      <ScreenShell profile={profile} activeRoute={route} onNavigate={navigate}>
        {recoveryNotice && (
          <div className="max-w-4xl mx-auto mb-4 bg-[#1B221E] border border-[#3FA36C] rounded-lg px-4 py-3 flex items-center justify-between text-xs">
            <span>
              Save your account recovery code (shown once):{' '}
              <strong className="font-mono-tabular text-[#6FE0A0]">{recoveryNotice}</strong>
            </span>
            <button
              type="button"
              onClick={() => setRecoveryNotice(null)}
              className="px-2.5 py-1 rounded bg-[#202429] text-[#CBD2D9]"
            >
              Dismiss
            </button>
          </div>
        )}

        {wsNotice && (
          <div className="max-w-6xl mx-auto mb-3 bg-[#1C2024] border border-[#353C45] rounded px-3 py-2 flex items-center justify-between text-xs text-[#CBD2D9]">
            <span>{wsNotice}</span>
            <button type="button" onClick={() => setWsNotice(null)} className="text-[#9AA1A9]">
              Dismiss
            </button>
          </div>
        )}

        {!profile || route === 'auth' ? (
          <AuthScreen
            onAuthenticated={async (prof, token, recoveryCode) => {
              setAuthToken(token);
              setProfile(prof);
              if (recoveryCode) setRecoveryNotice(recoveryCode);
              await refreshProfileData();
              setRoute('menu');
            }}
          />
        ) : route === 'menu' ? (
          <div className="max-w-6xl mx-auto space-y-6 animate-fade-in">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-7 relative rounded-lg overflow-hidden border border-[#2C3138] min-h-[260px] flex flex-col justify-end p-6">
                <img
                  src={MAP_LOADING_IMAGES[team?.mapId ?? 'forest_night']}
                  alt="Selected horror sector"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-55"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#111315] via-[#111315]/60 to-transparent" />
                <div className="relative z-10 space-y-2">
                  <div className="text-xs font-semibold text-[#6FE0A0] uppercase tracking-wider">
                    2-6 Survivors vs. Independent AI Hunter
                  </div>
                  <h1 className="font-display text-4xl font-bold text-[#E6E9EC]">
                    Survive the Night Together
                  </h1>
                  <p className="text-sm text-[#CBD2D9] max-w-xl">
                    Restore power, unlock sealed wings, outmaneuver mutated creatures, and evade the
                    AI Hunter across five haunted locations.
                  </p>
                  <div className="pt-2 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => navigate('lobby')}
                      className="px-5 py-2.5 rounded-md bg-[#3FA36C] text-[#0E1310] text-sm font-semibold flex items-center gap-2 hover:bg-[#4EB57D]"
                    >
                      <Play className="w-4 h-4" />
                      Enter Squad Lobby
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('profile')}
                      className="px-4 py-2.5 rounded-md bg-[#181B1F]/90 border border-[#323840] text-sm font-medium text-[#E6E9EC] flex items-center gap-2"
                    >
                      <User className="w-4 h-4 text-[#3FA36C]" />
                      Profile & History
                    </button>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                {[
                  { icon: Users, title: 'Squad Lobby', desc: 'Create team, invites, voice & ready', target: 'lobby' as const },
                  { icon: ShoppingBag, title: 'Store', desc: 'Skins, upgrades & XP exchange', target: 'store' as const },
                  { icon: Package, title: 'Inventory', desc: 'Equip skins & stun emitters', target: 'inventory' as const },
                  { icon: Award, title: 'Rankings', desc: 'Ranked tiers & leaderboard', target: 'ranking' as const },
                  { icon: Sliders, title: 'Settings', desc: 'Touch layout, audio & sensitivity', target: 'settings' as const },
                  ...(profile.role === 'owner'
                    ? [{ icon: Shield, title: 'Security', desc: 'Audit logs, anomalies & tests', target: 'owner' as const }]
                    : [{ icon: Compass, title: 'Profile', desc: 'Stats, privacy & match history', target: 'profile' as const }]),
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.title}
                      type="button"
                      onClick={() => navigate(card.target)}
                      className="bg-[#181B1F] border border-[#2C3138] hover:border-[#3FA36C] rounded-lg p-4 text-left flex flex-col justify-between transition-colors"
                    >
                      <Icon className="w-5 h-5 text-[#3FA36C]" />
                      <div className="mt-3">
                        <div className="font-display text-lg font-bold text-[#E6E9EC]">{card.title}</div>
                        <div className="text-xs text-[#9AA1A9] mt-0.5">{card.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Five Environments Preview */}
            <div>
              <h2 className="font-display text-xl font-bold text-[#E6E9EC] mb-3">
                Five Playable Environments
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {Object.values(MAPS).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      sendWs({ type: 'team:config', mapId: m.id, mode: team?.mode ?? 'casual' });
                      navigate('lobby');
                    }}
                    className="group bg-[#181B1F] border border-[#2C3138] hover:border-[#3FA36C] rounded-lg overflow-hidden text-left transition-colors"
                  >
                    <div className="aspect-video w-full overflow-hidden bg-[#0E1012]">
                      <img
                        src={MAP_LOADING_IMAGES[m.id]}
                        alt={m.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity"
                      />
                    </div>
                    <div className="p-3">
                      <div className="font-display text-base font-bold text-[#E6E9EC]">{m.name}</div>
                      <div className="text-[11px] text-[#9AA1A9] mt-0.5 line-clamp-2">{m.environmentTag}</div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : route === 'lobby' || route === 'matchmaking' ? (
          <div className="space-y-4">
            {route === 'matchmaking' && team?.inQueue && (
              <div className="max-w-7xl mx-auto bg-[#1B221E] border border-[#3FA36C] rounded-lg px-4 py-3 flex items-center justify-between">
                <div className="text-sm text-[#E6E9EC]">
                  Matchmaking active for <strong>{MAPS[team.mapId].name}</strong> ({team.mode}). Waiting for another online player or squad...
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => sendWs({ type: 'matchmaking:start', allowSoloPractice: true })}
                    className="px-3 py-1.5 rounded bg-[#3FA36C] text-[#0E1310] text-xs font-semibold"
                  >
                    Launch Solo Run Now
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sendWs({ type: 'matchmaking:cancel' });
                      setRoute('lobby');
                    }}
                    className="px-3 py-1.5 rounded bg-[#202429] text-xs text-[#CBD2D9]"
                  >
                    Cancel Queue
                  </button>
                </div>
              </div>
            )}
            <LobbyAndMatchmaking
              profile={profile}
              team={team}
              chatMessages={chatMessages}
              micEnabled={micEnabled}
              micError={micError}
              pendingInvite={pendingInvite}
              onAcceptInvite={(code) => {
                sendWs({ type: 'team:join', code });
                setPendingInvite(null);
              }}
              onDismissInvite={() => setPendingInvite(null)}
              onCreateTeam={() => sendWs({ type: 'team:create' })}
              onJoinTeam={(code) => sendWs({ type: 'team:join', code })}
              onInvitePlayer={(username) => sendWs({ type: 'team:invite', username })}
              onKickMember={(targetUserId) => sendWs({ type: 'team:kick', targetUserId })}
              onPromoteMember={(targetUserId) => sendWs({ type: 'team:promote', targetUserId })}
              onSetConfig={(mapId, mode) => sendWs({ type: 'team:config', mapId, mode })}
              onToggleReady={(ready) => sendWs({ type: 'team:ready', ready })}
              onStartMatchmaking={(allowSoloPractice) =>
                sendWs({ type: 'matchmaking:start', allowSoloPractice })
              }
              onCancelMatchmaking={() => sendWs({ type: 'matchmaking:cancel' })}
              onToggleMic={handleToggleMic}
              onSendChat={(text) => sendWs({ type: 'chat:send', channel: 'team', text })}
            />
          </div>
        ) : route === 'results' && endedSnapshot ? (
          <div className="max-w-3xl mx-auto bg-[#181B1F] border border-[#2C3138] rounded-lg p-6 space-y-5">
            <div className="border-b border-[#262B31] pb-4">
              <div className="text-xs font-semibold text-[#3FA36C] uppercase">
                {MAPS[endedSnapshot.mapId].name} · {endedSnapshot.mode}
              </div>
              <h1 className="font-display text-4xl font-bold mt-1">
                {endedSnapshot.winner === 'survivors'
                  ? 'Survivors Escaped'
                  : endedSnapshot.winner === 'timeout'
                    ? 'Match Timed Out'
                    : 'Hunter Prevailed'}
              </h1>
              <p className="text-xs text-[#9AA1A9] mt-1">{endedSnapshot.lastEventText}</p>
            </div>

            <div className="space-y-2 text-xs">
              {endedSnapshot.players.map((p) => (
                <div
                  key={p.userId}
                  className="flex items-center justify-between bg-[#121518] border border-[#242930] rounded p-3"
                >
                  <div>
                    <div className="font-semibold text-[#E6E9EC]">{p.username}</div>
                    <div className="text-[#9AA1A9]">
                      Tasks Completed: {p.objectivesDone} · {p.eliminated ? 'Eliminated' : 'Survived'}
                    </div>
                  </div>
                  <div className="font-mono-tabular text-[#3FA36C]">
                    {p.userId === profile.id ? `Current Balance: ${profile.lwCoins} LW` : ''}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigate('lobby')}
                className="px-5 py-2.5 rounded-md bg-[#3FA36C] text-[#0E1310] text-sm font-semibold"
              >
                Return to Squad Lobby
              </button>
              <button
                type="button"
                onClick={() => navigate('profile')}
                className="px-4 py-2.5 rounded-md bg-[#202429] border border-[#323840] text-sm"
              >
                View Match Rewards
              </button>
            </div>
          </div>
        ) : route === 'store' ? (
          <StoreScreen
            profile={profile}
            inventory={inventory}
            onUpdated={(nextProf, nextInv) => {
              setProfile(nextProf);
              setInventory(nextInv);
            }}
          />
        ) : route === 'inventory' ? (
          <InventoryScreen
            profile={profile}
            inventory={inventory}
            onProfileChange={setProfile}
          />
        ) : route === 'ranking' ? (
          <RankingScreen />
        ) : route === 'profile' ? (
          <ProfileScreen
            profile={profile}
            matchHistory={matchHistory}
            transactions={transactions}
            blockedUsers={blockedUsers}
            onLogout={handleLogout}
            onRefresh={refreshProfileData}
          />
        ) : route === 'settings' ? (
          <SettingsScreen settings={profile.settings} onSave={handleSaveSettings} />
        ) : route === 'owner' && profile.role === 'owner' ? (
          <OwnerSecurityConsole />
        ) : (
          <div className="text-center text-sm text-[#9AA1A9] py-12">Section unavailable.</div>
        )}
      </ScreenShell>
    </>
  );
}

export default App;
