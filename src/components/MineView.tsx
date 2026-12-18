import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Calendar, Trophy, Zap } from 'lucide-react';
import {
  DAILY_CLICK_LIMIT,
  getMsUntilUzbekistanMidnight,
  type PlayerProfile,
} from '../shared/vyro.ts';
import { api, ApiError } from '../lib/api.ts';
import { triggerHaptic } from '../lib/telegram.ts';
import { VyroLogo } from './VyroLogo.tsx';

interface FloatingReward {
  id: string;
  x: number;
  y: number;
  amount: number;
}

interface PulseRing {
  id: string;
}

interface MineViewProps {
  profile: PlayerProfile;
  onProfileUpdate: (profile: PlayerProfile) => void;
  onOpenBoost: () => void;
  onOpenDaily: () => void;
  onOpenLeaderboard: () => void;
}

function formatCountdown(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function makeRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function MineView({
  profile,
  onProfileUpdate,
  onOpenBoost,
  onOpenDaily,
  onOpenLeaderboard,
}: MineViewProps) {
  const [pressing, setPressing] = useState(false);
  const [floaters, setFloaters] = useState<FloatingReward[]>([]);
  const [rings, setRings] = useState<PulseRing[]>([]);
  const [clickError, setClickError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(() => formatCountdown(getMsUntilUzbekistanMidnight()));
  const lastTapMsRef = useRef<number>(0);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setCountdown(formatCountdown(getMsUntilUzbekistanMidnight()));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const progressPct = Math.round((profile.dailyClicksRemaining / DAILY_CLICK_LIMIT) * 100);
  const isLimitReached = profile.dailyClicksRemaining <= 0;

  async function executeTap(clientX?: number, clientY?: number) {
    if (isLimitReached) {
      setClickError('Daily limit of 500 clicks reached. Resets at 00:00 Uzbekistan time.');
      return;
    }

    const now = performance.now();
    // Prevent accidental double-tap / hardware bounce (< 65ms)
    if (now - lastTapMsRef.current < 65) {
      return;
    }
    lastTapMsRef.current = now;
    setClickError(null);

    const rect = buttonRef.current?.getBoundingClientRect();
    const relX =
      rect && typeof clientX === 'number' ? clientX - rect.left : rect ? rect.width / 2 : 110;
    const relY =
      rect && typeof clientY === 'number' ? clientY - rect.top : rect ? rect.height / 2 : 90;

    setPressing(true);
    window.setTimeout(() => setPressing(false), 110);

    const reqId = makeRequestId();
    const ringId = reqId;
    setRings((prev) => [...prev.slice(-4), { id: ringId }]);
    window.setTimeout(() => {
      setRings((prev) => prev.filter((r) => r.id !== ringId));
    }, 400);

    try {
      const res = await api.mineClick(reqId);
      onProfileUpdate(res.profile);
      triggerHaptic('light');

      const floaterId = reqId;
      setFloaters((prev) => [
        ...prev.slice(-10),
        { id: floaterId, x: relX, y: relY, amount: res.earned },
      ]);
      window.setTimeout(() => {
        setFloaters((prev) => prev.filter((f) => f.id !== floaterId));
      }, 660);
    } catch (err) {
      triggerHaptic('error');
      if (err instanceof ApiError) {
        setClickError(err.message);
      } else {
        setClickError('Connection interrupted. Tap again.');
      }
    }
  }

  return (
    <section className="w-full flex flex-col gap-6 animate-view-enter">
      {/* Balance + Quick Leaderboard Trigger */}
      <div className="flex flex-col items-center text-center pt-2">
        <span className="text-xs font-medium tracking-[0.16em] text-neutral-400">
          TOTAL BALANCE
        </span>
        <div className="mt-2 flex items-baseline justify-center gap-2">
          <span className="font-mono tabular-nums text-4xl sm:text-5xl font-semibold tracking-tight text-white">
            {profile.balance.toLocaleString()}
          </span>
          <span className="text-sm font-semibold tracking-[0.12em] text-neutral-400">VYRO</span>
        </div>
        <div className="mt-2 flex items-center gap-2 text-xs text-neutral-400">
          <span>Level {profile.boostLevel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">+{profile.perClick} VYRO per click</span>
        </div>
      </div>

      {/* Central Mine Surface */}
      <div className="relative flex flex-col items-center justify-center py-4">
        <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
          {rings.map((ring) => (
            <span
              key={ring.id}
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-full border border-white/30 animate-ring-pulse"
            />
          ))}

          <button
            ref={buttonRef}
            type="button"
            aria-label={`Mine VYRO (+${profile.perClick} per click)`}
            disabled={isLimitReached}
            onPointerDown={(e) => {
              if (!e.isPrimary || e.button > 0) return;
              e.preventDefault();
              void executeTap(e.clientX, e.clientY);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                void executeTap();
              }
            }}
            className={`relative w-full h-full rounded-full border transition-transform duration-100 flex flex-col items-center justify-center select-none touch-manipulation cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white ${
              isLimitReached
                ? 'border-neutral-800 bg-neutral-950 text-neutral-600 cursor-not-allowed'
                : 'border-neutral-700 bg-neutral-950 text-white hover:border-neutral-500'
            } ${pressing ? 'scale-[0.94]' : 'scale-100'}`}
          >
            <div className="pointer-events-none flex flex-col items-center gap-3">
              <VyroLogo size={54} />
              <span className="text-xs font-semibold tracking-[0.2em] text-neutral-300">
                {isLimitReached ? 'LIMIT REACHED' : 'TAP TO MINE'}
              </span>
            </div>

            {floaters.map((item) => (
              <span
                key={item.id}
                aria-hidden="true"
                style={{ left: `${item.x}px`, top: `${item.y}px` }}
                className="pointer-events-none absolute font-mono tabular-nums text-lg font-semibold text-white animate-float-reward whitespace-nowrap"
              >
                +{item.amount} VYRO
              </span>
            ))}
          </button>
        </div>

        {clickError && (
          <p role="status" className="mt-3 text-xs text-neutral-300 text-center max-w-xs">
            {clickError}
          </p>
        )}
      </div>

      {/* Daily Click Quota Meter */}
      <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4">
        <div className="flex items-center justify-between text-xs mb-2.5">
          <span className="text-neutral-400">Daily clicks remaining</span>
          <span className="font-mono tabular-nums font-medium text-white">
            {profile.dailyClicksRemaining} / {DAILY_CLICK_LIMIT}
          </span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-neutral-900 overflow-hidden">
          <div
            className="h-full bg-white transition-all duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="mt-2.5 flex items-center justify-between text-[11px] text-neutral-500">
          <span>Unused clicks do not carry over</span>
          <span className="font-mono tabular-nums">Reset {countdown} UZT</span>
        </div>
      </div>

      {/* Action Modules: Boost, Daily Reward, Leaderboard */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={onOpenBoost}
          className="min-h-[60px] rounded-2xl border border-neutral-800 bg-neutral-950 hover:border-neutral-600 transition-colors p-4 flex items-center justify-between text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl border border-neutral-800 bg-black flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">Boost</p>
              <p className="text-xs text-neutral-400 truncate">
                {profile.boostLevel >= 5 ? 'Max Level 5' : `Level ${profile.boostLevel} / 5`}
              </p>
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-neutral-500 shrink-0" />
        </button>

        <button
          type="button"
          onClick={onOpenDaily}
          className="min-h-[60px] rounded-2xl border border-neutral-800 bg-neutral-950 hover:border-neutral-600 transition-colors p-4 flex items-center justify-between text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl border border-neutral-800 bg-black flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">Daily Reward</p>
              <p className="text-xs text-neutral-400 truncate">
                {profile.canClaimDailyReward
                  ? `Day ${profile.nextDailyRewardDay} ready`
                  : `Streak ${profile.dailyStreak} / 7`}
              </p>
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-neutral-500 shrink-0" />
        </button>

        <button
          type="button"
          onClick={onOpenLeaderboard}
          className="min-h-[60px] rounded-2xl border border-neutral-800 bg-neutral-950 hover:border-neutral-600 transition-colors p-4 flex items-center justify-between text-left cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl border border-neutral-800 bg-black flex items-center justify-center shrink-0">
              <Trophy className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-medium text-white truncate">Leaderboard</p>
              <p className="text-xs text-neutral-400 truncate">Top 100 · 24h cycle</p>
            </div>
          </div>
          <ArrowUpRight className="w-4 h-4 text-neutral-500 shrink-0" />
        </button>
      </div>
    </section>
  );
}
