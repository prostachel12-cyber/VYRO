import { useState } from 'react';
import { X, Check } from 'lucide-react';
import { DAILY_REWARDS, type PlayerProfile } from '../shared/vyro.ts';
import { api, ApiError } from '../lib/api.ts';
import { triggerHaptic } from '../lib/telegram.ts';

interface DailyRewardSheetProps {
  open: boolean;
  onClose: () => void;
  profile: PlayerProfile;
  onProfileUpdate: (profile: PlayerProfile) => void;
}

export function DailyRewardSheet({ open, onClose, profile, onProfileUpdate }: DailyRewardSheetProps) {
  const [claiming, setClaiming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimedBanner, setClaimedBanner] = useState<string | null>(null);

  if (!open) return null;

  async function handleClaim() {
    setError(null);
    setClaimedBanner(null);
    setClaiming(true);
    try {
      const res = await api.claimDailyReward();
      onProfileUpdate(res.profile);
      triggerHaptic('success');
      setClaimedBanner(`Day ${res.claimedDay} claimed: +${res.rewardAmount.toLocaleString()} VYRO.`);
    } catch (err) {
      triggerHaptic('error');
      setError(err instanceof ApiError ? err.message : 'Unable to claim daily reward.');
    } finally {
      setClaiming(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Daily Reward Cycle"
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-neutral-800 bg-neutral-950 p-6 max-h-[88dvh] overflow-y-auto animate-view-enter">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-semibold text-white">7-Day Daily Reward</h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              One reward per day · Missing a day resets the streak
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Daily Reward"
            className="w-11 h-11 rounded-full border border-neutral-800 flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-neutral-700 bg-black p-3 text-xs text-neutral-200">
            {error}
          </div>
        )}
        {claimedBanner && (
          <div className="mb-4 rounded-xl border border-neutral-700 bg-black p-3 text-xs text-white">
            {claimedBanner}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2.5 mb-5">
          {DAILY_REWARDS.map((item) => {
            const isPastClaimed = !profile.canClaimDailyReward
              ? item.day <= profile.dailyStreak
              : item.day < profile.nextDailyRewardDay;
            const isCurrentTarget = profile.canClaimDailyReward && item.day === profile.nextDailyRewardDay;

            return (
              <div
                key={item.day}
                className={`rounded-2xl border p-3.5 flex items-center justify-between ${
                  item.day === 7 ? 'col-span-2' : ''
                } ${
                  isCurrentTarget
                    ? 'border-white bg-neutral-900'
                    : isPastClaimed
                      ? 'border-neutral-800 bg-black opacity-70'
                      : 'border-neutral-900 bg-black'
                }`}
              >
                <div>
                  <p className="text-xs text-neutral-400">Day {item.day}</p>
                  <p className="mt-0.5 font-mono tabular-nums text-sm font-semibold text-white">
                    +{item.reward.toLocaleString()} VYRO
                  </p>
                </div>
                {isPastClaimed && <Check className="w-4 h-4 text-neutral-400" />}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          disabled={!profile.canClaimDailyReward || claiming}
          onClick={() => void handleClaim()}
          className="w-full h-12 rounded-xl bg-white text-black text-sm font-semibold hover:bg-neutral-200 disabled:bg-neutral-800 disabled:text-neutral-500 disabled:cursor-not-allowed cursor-pointer"
        >
          {claiming
            ? 'Claiming...'
            : profile.canClaimDailyReward
              ? `Claim Day ${profile.nextDailyRewardDay} (+${profile.nextDailyRewardAmount.toLocaleString()} VYRO)`
              : 'Already Claimed Today'}
        </button>
      </div>
    </div>
  );
}
