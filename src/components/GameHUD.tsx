import React, { useState } from 'react';
import {
  Camera,
  Eye,
  Flashlight,
  Heart,
  MessageSquare,
  Send,
  Settings,
  ShieldAlert,
  Timer,
  Users,
} from 'lucide-react';
import { MAPS } from '../../shared/maps.ts';
import type { ChatMessage, MatchStateSnapshot, PlayerSettings } from '../../shared/types.ts';

interface GameHUDProps {
  snapshot: MatchStateSnapshot;
  myUserId: string;
  settings: PlayerSettings;
  hunterDistance: number;
  chatMessages: ChatMessage[];
  onSendChat: (text: string) => void;
  onSpectateSwitch: (targetUserId: string) => void;
  onToggleCameraMode: () => void;
  onOpenSettings: () => void;
  onLeaveMatch: () => void;
}

export const GameHUD: React.FC<GameHUDProps> = ({
  snapshot,
  myUserId,
  settings,
  hunterDistance,
  chatMessages,
  onSendChat,
  onSpectateSwitch,
  onToggleCameraMode,
  onOpenSettings,
  onLeaveMatch,
}) => {
  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState('');

  const me = snapshot.players.find((p) => p.userId === myUserId);
  const map = MAPS[snapshot.mapId];
  const aliveSurvivors = snapshot.players.filter((p) => !p.eliminated);

  const mins = Math.floor(snapshot.remainingSec / 60);
  const secs = snapshot.remainingSec % 60;
  const timerStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3">
      {/* Top Bar HUD (opaque/translucent dark charcoal without backdrop-blur over WebGL) */}
      <div className="flex items-start justify-between gap-3">
        {/* Left: Health, Stamina, Flashlight */}
        <div className="pointer-events-auto bg-[#14171A]/90 border border-[#2C3138] rounded-lg px-3 py-2 min-w-[210px]">
          <div className="flex items-center justify-between text-xs text-[#E6E9EC] font-medium">
            <span className="flex items-center gap-1.5">
              <Heart className="w-3.5 h-3.5 text-[#C94A4A]" />
              Health
            </span>
            <span className="font-mono-tabular">{me ? Math.round(me.health) : 0}%</span>
          </div>
          <div className="w-full h-1.5 bg-[#202429] rounded mt-1 overflow-hidden">
            <div
              className="h-full bg-[#C94A4A] transition-all"
              style={{ width: `${me ? Math.max(0, me.health) : 0}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#9AA1A9] mt-2">
            <span>Stamina</span>
            <span className="font-mono-tabular">{me ? Math.round(me.stamina) : 0}%</span>
          </div>
          <div className="w-full h-1 bg-[#202429] rounded mt-0.5 overflow-hidden">
            <div
              className="h-full bg-[#3FA36C]"
              style={{ width: `${me ? Math.max(0, me.stamina) : 0}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#9AA1A9] mt-2">
            <span className="flex items-center gap-1">
              <Flashlight className="w-3 h-3 text-[#3FA36C]" />
              Battery
            </span>
            <span className="font-mono-tabular">{me ? Math.round(me.flashlightBattery) : 0}%</span>
          </div>
        </div>

        {/* Center: Map, Match Timer, Hunter Proximity Alert */}
        <div className="bg-[#14171A]/90 border border-[#2C3138] rounded-lg px-4 py-2 text-center">
          <div className="text-[11px] text-[#9AA1A9]">
            {map.name} · {snapshot.mode === 'ranked' ? 'Ranked' : 'Standard'}
          </div>
          <div className="font-mono-tabular text-xl font-semibold text-[#E6E9EC] flex items-center justify-center gap-1.5 mt-0.5">
            <Timer className="w-4 h-4 text-[#3FA36C]" />
            {timerStr}
          </div>
          {hunterDistance < 16 && !me?.eliminated && (
            <div className="text-[11px] text-[#E06C6C] font-medium mt-0.5 flex items-center justify-center gap-1">
              <ShieldAlert className="w-3.5 h-3.5" />
              Hunter Proximity ({Math.round(hunterDistance)}m)
            </div>
          )}
        </div>

        {/* Right: Objectives + Team Status + Quick Controls */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleCameraMode}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#14171A]/90 border border-[#2C3138] text-xs text-[#E6E9EC] flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5 text-[#3FA36C]" />
              {settings.cameraMode === 'fpp' ? 'FPP' : 'TPP'}
            </button>
            <button
              type="button"
              onClick={() => setChatOpen((o) => !o)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#14171A]/90 border border-[#2C3138] text-xs text-[#E6E9EC] flex items-center gap-1.5"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#3FA36C]" />
              Chat
            </button>
            <button
              type="button"
              onClick={onOpenSettings}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#14171A]/90 border border-[#2C3138] text-xs text-[#E6E9EC]"
              aria-label="In-match settings"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onLeaveMatch}
              className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#1C1617]/90 border border-[#4D2B2E] text-xs text-[#E6A0A0]"
            >
              Exit
            </button>
          </div>

          <div className="bg-[#14171A]/90 border border-[#2C3138] rounded-lg px-3 py-2 w-[240px] text-xs">
            <div className="font-semibold text-[#E6E9EC] mb-1">
              Objectives ({snapshot.objectives.filter((o) => o.completed).length}/{snapshot.objectives.length})
            </div>
            <div className="space-y-1">
              {snapshot.objectives.map((o) => (
                <div
                  key={o.id}
                  className={`flex items-center justify-between gap-2 ${
                    o.completed ? 'text-[#3FA36C] line-through' : 'text-[#CBD2D9]'
                  }`}
                >
                  <span className="truncate">{o.title}</span>
                  <span className="font-mono-tabular text-[10px]">
                    {o.completed ? 'Done' : `${Math.round(o.progress * 100)}%`}
                  </span>
                </div>
              ))}
              {snapshot.extractionUnlocked && (
                <div className="text-[#6FE0A0] font-semibold pt-1 border-t border-[#2C3138]">
                  Extraction Open: Reach Exit Zone
                </div>
              )}
            </div>

            <div className="mt-2 pt-2 border-t border-[#2C3138]">
              <div className="flex items-center gap-1 text-[11px] text-[#9AA1A9] mb-1">
                <Users className="w-3 h-3" />
                Survivors ({aliveSurvivors.length}/{snapshot.players.length})
              </div>
              <div className="space-y-0.5">
                {snapshot.players.map((p) => (
                  <div key={p.userId} className="flex items-center justify-between text-[11px]">
                    <span className={p.eliminated ? 'text-[#737A82] line-through' : 'text-[#E6E9EC]'}>
                      {p.username} {!p.connected ? '(Disconnected)' : ''}
                    </span>
                    <span className="font-mono-tabular text-[#9AA1A9]">
                      {p.eliminated ? 'Out' : `${Math.round(p.health)}%`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Live Match Event Feed */}
      {snapshot.lastEventText && (
        <div className="self-center bg-[#14171A]/90 border border-[#2C3138] rounded px-3 py-1 text-xs text-[#CBD2D9]">
          {snapshot.lastEventText}
        </div>
      )}

      {/* Spectator Mode Overlay */}
      {me?.eliminated && aliveSurvivors.length > 0 && (
        <div className="pointer-events-auto self-center mb-4 bg-[#14171A]/95 border border-[#3FA36C]/50 rounded-lg px-5 py-3 flex items-center gap-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#E6E9EC]">
            <Eye className="w-4 h-4 text-[#3FA36C]" />
            <span>
              Spectating:{' '}
              {aliveSurvivors.find((s) => s.userId === me.spectatingTargetId)?.username ||
                aliveSurvivors[0].username}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {aliveSurvivors.map((s) => (
              <button
                key={s.userId}
                type="button"
                onClick={() => onSpectateSwitch(s.userId)}
                className={`px-3 py-1.5 rounded text-xs font-medium border ${
                  me.spectatingTargetId === s.userId
                    ? 'bg-[#3FA36C] text-[#0E1210] border-[#6FE0A0]'
                    : 'bg-[#1D2126] text-[#E6E9EC] border-[#2C3138]'
                }`}
              >
                {s.username} ({Math.round(s.health)}%)
              </button>
            ))}
          </div>
        </div>
      )}

      {/* In-Match Text Chat Drawer (Voice restricted during active match per spec) */}
      {chatOpen && (
        <div className="pointer-events-auto fixed left-4 top-36 w-72 bg-[#14171A]/95 border border-[#2C3138] rounded-lg p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[#E6E9EC]">
            <span>Match Radio Chat (Voice Restricted)</span>
            <button type="button" onClick={() => setChatOpen(false)} className="text-[#9AA1A9]">
              Close
            </button>
          </div>
          <div className="h-32 overflow-y-auto space-y-1 text-xs">
            {chatMessages
              .filter((m) => m.channel === 'match')
              .slice(-20)
              .map((m) => (
                <div key={m.id} className="text-[#CBD2D9]">
                  <span className="text-[#3FA36C] font-medium">{m.senderName}: </span>
                  <span>{m.text}</span>
                </div>
              ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatDraft.trim()) return;
              onSendChat(chatDraft.trim());
              setChatDraft('');
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              maxLength={200}
              placeholder="Send team message..."
              className="flex-1 bg-[#1D2126] border border-[#2C3138] rounded px-2 py-1 text-xs text-[#E6E9EC]"
            />
            <button
              type="submit"
              className="px-2.5 py-1 bg-[#3FA36C] text-[#0E1210] rounded text-xs font-semibold"
              aria-label="Send message"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
