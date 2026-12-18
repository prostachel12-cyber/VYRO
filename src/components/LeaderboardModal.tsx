import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { LeaderboardEntry } from '../shared/vyro.ts';
import { api, ApiError } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';

interface LeaderboardModalProps {
  open: boolean;
  onClose: () => void;
  currentTelegramId: string;
}

function formatTimeRemaining(isoTarget: string): string {
  const diff = Math.max(0, new Date(isoTarget).getTime() - Date.now());
  const totalSec = Math.floor(diff / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function LeaderboardModal({ open, onClose, currentTelegramId }: LeaderboardModalProps) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState('--:--:--');
  const [data, setData] = useState<{
    cycleId: number;
    nextSettlementAt: string;
    lastSettledAt: string | null;
    myRank: number | null;
    entries: LeaderboardEntry[];
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getLeaderboard()
      .then((res) => {
        if (active) {
          setData(res);
          setCountdown(formatTimeRemaining(res.nextSettlementAt));
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Unable to load leaderboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [open]);

  useEffect(() => {
    if (!open || !data?.nextSettlementAt) return;
    const timer = window.setInterval(() => {
      setCountdown(formatTimeRemaining(data.nextSettlementAt));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, data?.nextSettlementAt]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Top 100 Leaderboard"
    >
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl border border-neutral-800 bg-neutral-950 p-5 sm:p-6 max-h-[90dvh] flex flex-col animate-view-enter">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-neutral-900 shrink-0">
          <div>
            <h2 className="text-lg font-semibold text-white">Top 100 Leaderboard</h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Cycle payout in <span className="font-mono tabular-nums text-white">{countdown}</span>
              {data?.myRank ? ` · Your rank #${data.myRank}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Leaderboard"
            className="w-11 h-11 rounded-full border border-neutral-800 flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="py-3 border-b border-neutral-900 grid grid-cols-3 gap-2 text-center shrink-0">
          <div className="rounded-xl border border-neutral-800 bg-black py-2 px-2">
            <p className="text-[11px] text-neutral-400">Ranks 1–3</p>
            <p className="font-mono tabular-nums text-xs font-semibold text-white mt-0.5">10,000 VYRO</p>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-black py-2 px-2">
            <p className="text-[11px] text-neutral-400">Ranks 4–10</p>
            <p className="font-mono tabular-nums text-xs font-semibold text-white mt-0.5">5,000 VYRO</p>
          </div>
          <div className="rounded-xl border border-neutral-800 bg-black py-2 px-2">
            <p className="text-[11px] text-neutral-400">Ranks 11–100</p>
            <p className="font-mono tabular-nums text-xs font-semibold text-white mt-0.5">1,000 VYRO</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto pt-3 divide-y divide-neutral-900">
          {loading ? (
            <p className="py-8 text-center text-xs text-neutral-400">Loading standings...</p>
          ) : error ? (
            <p className="py-8 text-center text-xs text-neutral-300">{error}</p>
          ) : !data || data.entries.length === 0 ? (
            <p className="py-8 text-center text-xs text-neutral-500">No players ranked yet.</p>
          ) : (
            data.entries.map((entry) => {
              const isSelf = entry.telegramId === currentTelegramId;
              const fullName = `${entry.firstName} ${entry.lastName}`.trim() || 'Telegram User';
              return (
                <div
                  key={`${entry.rank}-${entry.telegramId}`}
                  className={`py-3 px-2 flex items-center justify-between gap-3 ${
                    isSelf ? 'bg-neutral-900/70 rounded-xl' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="w-7 text-left font-mono tabular-nums text-xs font-semibold text-neutral-400 shrink-0">
                      #{entry.rank}
                    </span>
                    <Avatar
                      photoUrl={entry.photoUrl}
                      firstName={entry.firstName}
                      lastName={entry.lastName}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {fullName}
                        {isSelf ? ' (You)' : ''}
                      </p>
                      <p className="text-xs text-neutral-500 truncate">
                        {entry.username ? `@${entry.username}` : 'No username'}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono tabular-nums text-xs font-semibold text-white">
                      {entry.balance.toLocaleString()}
                    </p>
                    <p className="font-mono tabular-nums text-[10px] text-neutral-500">
                      +{entry.dailyReward.toLocaleString()} / 24h
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
