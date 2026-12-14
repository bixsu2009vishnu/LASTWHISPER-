import React, { useState } from 'react';
import {
  Ban,
  Check,
  Crown,
  Flag,
  Mic,
  MicOff,
  Play,
  Send,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { MAPS } from '../../shared/maps.ts';
import type { ChatMessage, GameMode, MapId, PublicProfile, TeamState } from '../../shared/types.ts';
import { AvatarPreview3D } from '../components/AvatarPreview3D.tsx';
import { api } from '../services/api.ts';

interface LobbyAndMatchmakingProps {
  profile: PublicProfile;
  team: TeamState | null;
  chatMessages: ChatMessage[];
  micEnabled: boolean;
  micError: string | null;
  pendingInvite: { teamCode: string; fromUsername: string; mapId: MapId } | null;
  onAcceptInvite: (code: string) => void;
  onDismissInvite: () => void;
  onCreateTeam: () => void;
  onJoinTeam: (code: string) => void;
  onInvitePlayer: (username: string) => void;
  onKickMember: (userId: string) => void;
  onPromoteMember: (userId: string) => void;
  onSetConfig: (mapId: MapId, mode: GameMode) => void;
  onToggleReady: (ready: boolean) => void;
  onStartMatchmaking: (allowSoloPractice: boolean) => void;
  onCancelMatchmaking: () => void;
  onToggleMic: () => void;
  onSendChat: (text: string) => void;
}

export const LobbyAndMatchmaking: React.FC<LobbyAndMatchmakingProps> = ({
  profile,
  team,
  chatMessages,
  micEnabled,
  micError,
  pendingInvite,
  onAcceptInvite,
  onDismissInvite,
  onCreateTeam,
  onJoinTeam,
  onInvitePlayer,
  onKickMember,
  onPromoteMember,
  onSetConfig,
  onToggleReady,
  onStartMatchmaking,
  onCancelMatchmaking,
  onToggleMic,
  onSendChat,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [chatText, setChatText] = useState('');
  const [reportTarget, setReportTarget] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('Harassment or abusive chat');
  const [safetyMsg, setSafetyMsg] = useState<string | null>(null);

  const isLeader = team?.leaderId === profile.id;
  const meMember = team?.members.find((m) => m.userId === profile.id);
  const selectedMap = MAPS[team?.mapId ?? 'forest_night'];
  const allReady = team ? team.members.every((m) => m.ready) : false;

  return (
    <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Pending Team Invitation Banner */}
      {pendingInvite && (
        <div className="lg:col-span-12 bg-[#1B221E] border border-[#3FA36C] rounded-lg px-4 py-3 flex items-center justify-between gap-4">
          <div className="text-sm text-[#E6E9EC]">
            <strong>{pendingInvite.fromUsername}</strong> invited you to squad{' '}
            <span className="font-mono-tabular text-[#6FE0A0]">{pendingInvite.teamCode}</span> (
            {MAPS[pendingInvite.mapId].name})
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onAcceptInvite(pendingInvite.teamCode)}
              className="px-3 py-1.5 rounded bg-[#3FA36C] text-[#0E1310] text-xs font-semibold"
            >
              Join Team
            </button>
            <button
              type="button"
              onClick={onDismissInvite}
              className="px-3 py-1.5 rounded bg-[#202429] border border-[#323840] text-xs text-[#CBD2D9]"
            >
              Decline
            </button>
          </div>
        </div>
      )}

      {/* Left: Standing 3D Character Avatar & Voice Controls */}
      <div className="lg:col-span-4 bg-[#181B1F] border border-[#2C3138] rounded-lg p-4 flex flex-col">
        <div className="flex items-center justify-between mb-2">
          <div>
            <h2 className="font-display text-xl font-bold text-[#E6E9EC]">{profile.username}</h2>
            <p className="text-xs text-[#9AA1A9]">
              {profile.rankTier} · {profile.rankPoints} RP · {profile.selectedSkin}
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleMic}
            className={`px-3 py-2 rounded-md border text-xs font-semibold flex items-center gap-1.5 ${
              micEnabled
                ? 'bg-[#3FA36C] text-[#0E1310] border-[#6FE0A0]'
                : 'bg-[#202429] text-[#E6E9EC] border-[#323840]'
            }`}
          >
            {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            {micEnabled ? 'Mic Active' : 'Enable Mic'}
          </button>
        </div>

        {micError && <p className="text-xs text-[#E08A8A] mb-2">{micError}</p>}
        <p className="text-[11px] text-[#9AA1A9] mb-2">
          Pre-match voice chat requires your explicit microphone permission. Audio is never recorded.
        </p>

        <div className="flex-1 min-h-[260px] rounded-lg bg-[#121518] border border-[#242930] overflow-hidden">
          <AvatarPreview3D skinId={profile.selectedSkin} />
        </div>
      </div>

      {/* Center: Team Roster, Map/Mode Selection, Matchmaking */}
      <div className="lg:col-span-5 bg-[#181B1F] border border-[#2C3138] rounded-lg p-4 flex flex-col justify-between gap-4">
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-[#262B31]">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-[#3FA36C]" />
              <h2 className="font-display text-xl font-bold">
                Squad Lobby {team ? `(${team.members.length}/6)` : ''}
              </h2>
            </div>
            {team && (
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#9AA1A9]">Code:</span>
                <span className="font-mono-tabular text-sm font-semibold text-[#6FE0A0]">
                  {team.code}
                </span>
                <button
                  type="button"
                  onClick={onCreateTeam}
                  className="px-2.5 py-1 rounded bg-[#202429] border border-[#323840] text-xs text-[#CBD2D9]"
                >
                  New Team
                </button>
              </div>
            )}
          </div>

          {/* Join or Invite Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!joinCode.trim()) return;
                onJoinTeam(joinCode.trim());
                setJoinCode('');
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="Join squad code..."
                maxLength={10}
                className="flex-1 bg-[#111315] border border-[#2C3138] rounded px-2.5 py-1.5 text-xs text-[#E6E9EC]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded bg-[#202429] border border-[#323840] text-xs font-medium"
              >
                Join
              </button>
            </form>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!inviteName.trim()) return;
                onInvitePlayer(inviteName.trim());
                setInviteName('');
              }}
              className="flex gap-1.5"
            >
              <input
                type="text"
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="Invite callsign..."
                maxLength={20}
                className="flex-1 bg-[#111315] border border-[#2C3138] rounded px-2.5 py-1.5 text-xs text-[#E6E9EC]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded bg-[#202429] border border-[#323840] text-xs font-medium flex items-center gap-1"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#3FA36C]" />
                Invite
              </button>
            </form>
          </div>

          {/* Squad Members */}
          <div className="mt-3 space-y-2">
            {team?.members.map((m) => (
              <div
                key={m.userId}
                className="flex items-center justify-between px-3 py-2 rounded-md bg-[#131619] border border-[#262B31]"
              >
                <div className="flex items-center gap-2">
                  {m.isLeader && <Crown className="w-3.5 h-3.5 text-[#D8B45E]" />}
                  <span className="text-sm font-medium text-[#E6E9EC]">{m.username}</span>
                  <span className="text-xs text-[#9AA1A9]">
                    {m.speaking ? 'Speaking' : m.voiceMuted ? 'Muted' : 'Mic On'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs font-semibold ${
                      m.ready ? 'text-[#3FA36C]' : 'text-[#9AA1A9]'
                    }`}
                  >
                    {m.ready ? 'Ready' : 'Not Ready'}
                  </span>
                  {m.userId !== profile.id && (
                    <>
                      <button
                        type="button"
                        onClick={() => setReportTarget(m.username)}
                        title="Report player"
                        className="p-1 text-[#9AA1A9] hover:text-[#E6E9EC]"
                      >
                        <Flag className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.blockPlayer(m.username).catch(() => {});
                          setSafetyMsg(`Blocked ${m.username}.`);
                        }}
                        title="Block player"
                        className="p-1 text-[#9AA1A9] hover:text-[#E08A8A]"
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {isLeader && m.userId !== profile.id && (
                    <>
                      <button
                        type="button"
                        onClick={() => onPromoteMember(m.userId)}
                        title="Make Leader"
                        className="px-2 py-0.5 rounded bg-[#202429] text-[11px] text-[#CBD2D9]"
                      >
                        Leader
                      </button>
                      <button
                        type="button"
                        onClick={() => onKickMember(m.userId)}
                        title="Remove from team"
                        className="p-1 text-[#E08A8A]"
                      >
                        <UserMinus className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>

          {safetyMsg && <p className="text-xs text-[#3FA36C] mt-2">{safetyMsg}</p>}

          {reportTarget && (
            <div className="mt-3 p-3 rounded bg-[#14171A] border border-[#3A2B2E] space-y-2">
              <div className="text-xs font-semibold text-[#E6E9EC]">
                Report {reportTarget}
              </div>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full bg-[#111315] border border-[#2C3138] rounded px-2 py-1 text-xs"
              >
                <option>Harassment or abusive chat</option>
                <option>Invite spam</option>
                <option>Suspected cheating or exploit</option>
              </select>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await api.reportPlayer({ targetUsername: reportTarget, reason: reportReason }).catch(() => {});
                    setSafetyMsg(`Report submitted for ${reportTarget}.`);
                    setReportTarget(null);
                  }}
                  className="px-3 py-1 rounded bg-[#C94A4A] text-white text-xs font-medium"
                >
                  Submit Report
                </button>
                <button
                  type="button"
                  onClick={() => setReportTarget(null)}
                  className="px-3 py-1 rounded bg-[#202429] text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Map & Mode Selector + Ready / Matchmaking */}
        <div className="pt-3 border-t border-[#262B31] space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] text-[#9AA1A9] mb-1">Environment</label>
              <select
                disabled={!isLeader}
                value={team?.mapId ?? 'forest_night'}
                onChange={(e) =>
                  onSetConfig(e.target.value as MapId, team?.mode ?? 'casual')
                }
                className="w-full bg-[#111315] border border-[#2C3138] rounded px-2.5 py-2 text-xs text-[#E6E9EC] disabled:opacity-60"
              >
                {Object.values(MAPS).map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] text-[#9AA1A9] mb-1">Match Mode</label>
              <select
                disabled={!isLeader}
                value={team?.mode ?? 'casual'}
                onChange={(e) =>
                  onSetConfig(team?.mapId ?? 'forest_night', e.target.value as GameMode)
                }
                className="w-full bg-[#111315] border border-[#2C3138] rounded px-2.5 py-2 text-xs text-[#E6E9EC] disabled:opacity-60"
              >
                <option value="casual">Standard Survival (2-6)</option>
                <option value="ranked">Ranked Survival (2-6)</option>
              </select>
            </div>
          </div>

          <p className="text-xs text-[#9AA1A9]">
            {selectedMap.subtitle} — {selectedMap.description}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleReady(!meMember?.ready)}
              className={`px-4 py-2 rounded-md border text-xs font-semibold flex items-center gap-1.5 ${
                meMember?.ready
                  ? 'bg-[#2B7A4F] border-[#3FA36C] text-[#E6E9EC]'
                  : 'bg-[#202429] border-[#323840] text-[#E6E9EC]'
              }`}
            >
              <Check className="w-4 h-4" />
              {meMember?.ready ? 'Ready' : 'Mark Ready'}
            </button>

            {isLeader && !team?.inQueue && (
              <>
                <button
                  type="button"
                  disabled={!allReady}
                  onClick={() => onStartMatchmaking(false)}
                  className="flex-1 py-2 px-4 rounded-md bg-[#3FA36C] text-[#0E1310] text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-45"
                >
                  <Play className="w-4 h-4" />
                  {team && team.members.length >= 2 ? 'Deploy Squad' : 'Find Online Squad'}
                </button>
                {team && team.members.length === 1 && (
                  <button
                    type="button"
                    disabled={!allReady}
                    onClick={() => onStartMatchmaking(true)}
                    className="py-2 px-3 rounded-md bg-[#202429] border border-[#3FA36C]/60 text-xs font-medium text-[#6FE0A0] disabled:opacity-45"
                  >
                    Solo Survival Run
                  </button>
                )}
              </>
            )}

            {isLeader && team?.inQueue && (
              <button
                type="button"
                onClick={onCancelMatchmaking}
                className="flex-1 py-2 px-4 rounded-md bg-[#2B191B] border border-[#70363C] text-xs font-semibold text-[#F2B8B8]"
              >
                Cancel Matchmaking Queue
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Right: Pre-match Team Chat */}
      <div className="lg:col-span-3 bg-[#181B1F] border border-[#2C3138] rounded-lg p-4 flex flex-col">
        <h3 className="font-display text-lg font-bold text-[#E6E9EC] pb-2 border-b border-[#262B31]">
          Team Comms
        </h3>
        <div className="flex-1 min-h-[240px] max-h-[360px] overflow-y-auto py-3 space-y-2 text-xs">
          {chatMessages
            .filter((m) => m.channel === 'team')
            .map((m) => (
              <div key={m.id} className="bg-[#131619] border border-[#242930] rounded p-2">
                <div className="text-[#3FA36C] font-semibold">{m.senderName}</div>
                <div className="text-[#CBD2D9] mt-0.5 break-words">{m.text}</div>
              </div>
            ))}
          {chatMessages.filter((m) => m.channel === 'team').length === 0 && (
            <p className="text-[#788089]">No messages yet. Coordinate loadouts before deploying.</p>
          )}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!chatText.trim()) return;
            onSendChat(chatText.trim());
            setChatText('');
          }}
          className="flex gap-1.5 pt-2 border-t border-[#262B31]"
        >
          <input
            type="text"
            value={chatText}
            onChange={(e) => setChatText(e.target.value)}
            maxLength={200}
            placeholder="Message squad..."
            className="flex-1 bg-[#111315] border border-[#2C3138] rounded px-2.5 py-1.5 text-xs text-[#E6E9EC]"
          />
          <button
            type="submit"
            className="px-3 py-1.5 rounded bg-[#3FA36C] text-[#0E1310] text-xs font-semibold"
            aria-label="Send team chat"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
};
