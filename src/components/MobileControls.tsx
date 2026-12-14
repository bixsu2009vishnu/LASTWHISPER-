import React, { useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  Flashlight,
  Hand,
  ShieldAlert,
  Sparkles,
  Zap,
} from 'lucide-react';
import type { MatchPlayerState, PlayerSettings } from '../../shared/types.ts';
import type { MobileInputState } from '../game/GameCanvas.tsx';

interface VirtualJoystickProps {
  label: string;
  sizePx: number;
  onChange: (nx: number, ny: number) => void;
}

const VirtualJoystick: React.FC<VirtualJoystickProps> = ({ label, sizePx, onChange }) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const updateFromClient = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const maxR = rect.width * 0.36;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxR);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setKnob({ x: kx, y: ky });
    onChange(kx / maxR, -ky / maxR);
  };

  return (
    <div
      ref={padRef}
      style={{ width: sizePx, height: sizePx }}
      className="relative rounded-full bg-[#14171A]/75 border border-[#343B44] touch-none select-none flex items-center justify-center"
      onPointerDown={(e) => {
        e.stopPropagation();
        activePointerId.current = e.pointerId;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (activePointerId.current !== e.pointerId) return;
        updateFromClient(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (activePointerId.current !== e.pointerId) return;
        activePointerId.current = null;
        setKnob({ x: 0, y: 0 });
        onChange(0, 0);
      }}
      onPointerCancel={() => {
        activePointerId.current = null;
        setKnob({ x: 0, y: 0 });
        onChange(0, 0);
      }}
      aria-label={label}
    >
      <div
        style={{
          transform: `translate(${knob.x}px, ${knob.y}px)`,
        }}
        className="w-11 h-11 rounded-full bg-[#3FA36C]/80 border border-[#6FE0A0]/60 pointer-events-none"
      />
      <span className="absolute -bottom-5 text-[10px] tracking-wider text-[#9AA1A9] uppercase pointer-events-none">
        {label}
      </span>
    </div>
  );
};

interface MobileControlsProps {
  me: MatchPlayerState;
  settings: PlayerSettings;
  inputRef: React.MutableRefObject<MobileInputState>;
  nearbyObjective: { id: string; title: string; progress: number; blockedReason?: string } | null;
  onToggleFlashlight: () => void;
  onUseEquipment: (kind: 'flashbang' | 'stun' | 'activate_anti_hunter' | 'fire_anti_hunter') => void;
  onInteract: (objectiveId: string) => void;
}

export const MobileControls: React.FC<MobileControlsProps> = ({
  me,
  settings,
  inputRef,
  nearbyObjective,
  onToggleFlashlight,
  onUseEquipment,
  onInteract,
}) => {
  const [sprintLocked, setSprintLocked] = useState(false);
  const [crouchActive, setCrouchActive] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  React.useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 200);
    return () => clearInterval(id);
  }, []);

  if (me.eliminated) return null;

  const joySize = Math.round(118 * settings.controlLayout.joystickSize);
  const btnScale = settings.controlLayout.buttonScale;
  const opacity = settings.controlLayout.hudOpacity;
  const swap = settings.controlLayout.swapJoysticks;

  const antiActiveLeftSec = Math.max(0, Math.ceil((me.antiHunterActiveUntil - nowMs) / 1000));
  const flashbangCd = Math.max(0, Math.ceil((me.flashbangCooldownUntil - nowMs) / 1000));
  const stunCd = Math.max(0, Math.ceil((me.stunCooldownUntil - nowMs) / 1000));

  const moveJoystick = (
    <VirtualJoystick
      label="Move"
      sizePx={joySize}
      onChange={(nx, ny) => {
        inputRef.current.moveX = nx;
        inputRef.current.moveY = ny;
      }}
    />
  );

  const lookJoystick = (
    <VirtualJoystick
      label="Look"
      sizePx={joySize}
      onChange={(nx, ny) => {
        inputRef.current.lookDeltaX = nx;
        inputRef.current.lookDeltaY = ny;
      }}
    />
  );

  return (
    <div
      style={{ opacity }}
      className="pointer-events-none fixed inset-0 z-20 flex items-end justify-between px-5 pb-6"
    >
      {/* Left Side Controls */}
      <div className="pointer-events-auto flex items-end gap-4">
        {swap ? lookJoystick : moveJoystick}

        <div className="flex flex-col gap-2 mb-1" style={{ transform: `scale(${btnScale})`, transformOrigin: 'bottom left' }}>
          <button
            type="button"
            onClick={() => {
              const next = !sprintLocked;
              setSprintLocked(next);
              inputRef.current.sprinting = next;
            }}
            className={`min-w-[48px] min-h-[48px] px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1 transition-colors ${
              sprintLocked
                ? 'bg-[#3FA36C] text-[#0D100E] border-[#6FE0A0]'
                : 'bg-[#181B1F]/90 text-[#E6E9EC] border-[#2C3138]'
            }`}
          >
            <Zap className="w-4 h-4" />
            Sprint
          </button>
          <button
            type="button"
            onClick={() => {
              const next = !crouchActive;
              setCrouchActive(next);
              inputRef.current.crouching = next;
            }}
            className={`min-w-[48px] min-h-[48px] px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-1 transition-colors ${
              crouchActive
                ? 'bg-[#3FA36C] text-[#0D100E] border-[#6FE0A0]'
                : 'bg-[#181B1F]/90 text-[#E6E9EC] border-[#2C3138]'
            }`}
          >
            <ChevronDown className="w-4 h-4" />
            Crouch
          </button>
        </div>
      </div>

      {/* Center Interact Prompt */}
      {nearbyObjective && (
        <div className="pointer-events-auto mb-3 flex flex-col items-center gap-1.5">
          <button
            type="button"
            disabled={Boolean(nearbyObjective.blockedReason)}
            onPointerDown={() => {
              inputRef.current.interacting = true;
              if (!nearbyObjective.blockedReason) onInteract(nearbyObjective.id);
            }}
            onPointerUp={() => {
              inputRef.current.interacting = false;
            }}
            onPointerLeave={() => {
              inputRef.current.interacting = false;
            }}
            className="min-h-[48px] px-5 py-2.5 rounded-lg bg-[#181B1F]/95 border border-[#3FA36C] text-[#E6E9EC] text-xs font-semibold flex items-center gap-2 disabled:opacity-50"
          >
            <Hand className="w-4 h-4 text-[#3FA36C]" />
            <span>
              {nearbyObjective.blockedReason
                ? `${nearbyObjective.title} (${nearbyObjective.blockedReason})`
                : `Hold to Interact: ${nearbyObjective.title}`}
            </span>
          </button>
          {!nearbyObjective.blockedReason && (
            <div className="w-48 h-1.5 bg-[#1E2328] rounded overflow-hidden border border-[#2C3138]">
              <div
                className="h-full bg-[#3FA36C] transition-all"
                style={{ width: `${Math.round(nearbyObjective.progress * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {/* Right Side Controls */}
      <div className="pointer-events-auto flex items-end gap-4">
        <div
          className="grid grid-cols-2 gap-2 mb-1"
          style={{ transform: `scale(${btnScale})`, transformOrigin: 'bottom right' }}
        >
          <button
            type="button"
            onClick={onToggleFlashlight}
            className={`min-w-[48px] min-h-[48px] px-2.5 rounded-lg border text-xs font-medium flex flex-col items-center justify-center ${
              me.flashlightOn
                ? 'bg-[#3FA36C] text-[#0E1210] border-[#6FE0A0]'
                : 'bg-[#181B1F]/90 text-[#E6E9EC] border-[#2C3138]'
            }`}
          >
            <Flashlight className="w-4 h-4" />
            <span className="text-[10px]">Light</span>
          </button>

          <button
            type="button"
            onClick={() => {
              inputRef.current.jumpRequested = true;
            }}
            className="min-w-[48px] min-h-[48px] px-2.5 rounded-lg border bg-[#181B1F]/90 text-[#E6E9EC] border-[#2C3138] text-xs font-medium flex flex-col items-center justify-center active:bg-[#2A3038]"
          >
            <ArrowUp className="w-4 h-4" />
            <span className="text-[10px]">Jump</span>
          </button>

          <button
            type="button"
            disabled={me.flashbangCharges <= 0 || flashbangCd > 0}
            onClick={() => onUseEquipment('flashbang')}
            className="min-w-[48px] min-h-[48px] px-2.5 rounded-lg border bg-[#181B1F]/90 text-[#E6E9EC] border-[#2C3138] text-[10px] font-medium flex flex-col items-center justify-center disabled:opacity-45"
          >
            <Sparkles className="w-4 h-4 text-[#E0B653]" />
            <span>Flash ({flashbangCd > 0 ? `${flashbangCd}s` : me.flashbangCharges})</span>
          </button>

          <button
            type="button"
            disabled={me.stunAmmo <= 0 || stunCd > 0}
            onClick={() => onUseEquipment('stun')}
            className="min-w-[48px] min-h-[48px] px-2.5 rounded-lg border bg-[#181B1F]/90 text-[#E6E9EC] border-[#2C3138] text-[10px] font-medium flex flex-col items-center justify-center disabled:opacity-45"
          >
            <Zap className="w-4 h-4 text-[#5CB8FF]" />
            <span>Stun ({stunCd > 0 ? `${stunCd}s` : me.stunAmmo})</span>
          </button>

          {me.antiHunterUnlocked && (
            <button
              type="button"
              disabled={antiActiveLeftSec === 0 && me.antiHunterUsedCount >= 1}
              onClick={() =>
                onUseEquipment(antiActiveLeftSec > 0 ? 'fire_anti_hunter' : 'activate_anti_hunter')
              }
              className={`col-span-2 min-h-[44px] px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                antiActiveLeftSec > 0
                  ? 'bg-[#3FA36C] text-[#0E1210] border-[#6FE0A0]'
                  : 'bg-[#20262B]/95 text-[#6FE0A0] border-[#3FA36C]'
              } disabled:opacity-40`}
            >
              <ShieldAlert className="w-4 h-4" />
              <span>
                {antiActiveLeftSec > 0
                  ? `Repel Hunter (${antiActiveLeftSec}s)`
                  : me.antiHunterUsedCount >= 1
                    ? 'Anti-Hunter Expended'
                    : 'Activate Anti-Hunter (60s)'}
              </span>
            </button>
          )}
        </div>

        {swap ? moveJoystick : lookJoystick}
      </div>
    </div>
  );
};
