import { useState } from 'react';
import { X, Check, Lock } from 'lucide-react';
import { BOOST_LEVELS, type PlayerProfile } from '../shared/vyro.ts';
import { api, ApiError } from '../lib/api.ts';
import { triggerHaptic } from '../lib/telegram.ts';

interface BoostSheetProps {
  open: boolean;
  onClose: () => void;
  profile: PlayerProfile;
  onProfileUpdate: (profile: PlayerProfile) => void;
}

export function BoostSheet({ open, onClose, profile, onProfileUpdate }: BoostSheetProps) {
  const [purchasingLevel, setPurchasingLevel] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  if (!open) return null;

  async function handleBuy(targetLevel: number) {
    setError(null);
    setSuccessMsg(null);
    setPurchasingLevel(targetLevel);
    try {
      const res = await api.purchaseBoost(targetLevel);
      onProfileUpdate(res.profile);
      triggerHaptic('success');
      setSuccessMsg(`Upgraded to Level ${targetLevel}.`);
    } catch (err) {
      triggerHaptic('error');
      setError(err instanceof ApiError ? err.message : 'Upgrade failed.');
    } finally {
      setPurchasingLevel(null);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Boost Upgrades"
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-neutral-800 bg-neutral-950 p-6 max-h-[88dvh] overflow-y-auto animate-view-enter">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-semibold text-white">Boost Upgrades</h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Sequential upgrades · Balance{' '}
              <span className="font-mono tabular-nums text-white">
                {profile.balance.toLocaleString()}
              </span>{' '}
              VYRO
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Boost Upgrades"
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
        {successMsg && (
          <div className="mb-4 rounded-xl border border-neutral-700 bg-black p-3 text-xs text-white">
            {successMsg}
          </div>
        )}

        <div className="flex flex-col gap-3">
          {BOOST_LEVELS.map((tier) => {
            const isOwned = profile.boostLevel >= tier.level;
            const isNext = profile.boostLevel + 1 === tier.level;
            const canAfford = profile.balance >= tier.price;
            const isLocked = !isOwned && !isNext;

            return (
              <div
                key={tier.level}
                className={`rounded-2xl border p-4 flex items-center justify-between gap-4 ${
                  isOwned
                    ? 'border-neutral-700 bg-black'
                    : isNext
                      ? 'border-neutral-600 bg-neutral-900/50'
                      : 'border-neutral-900 bg-black/50 opacity-60'
                }`}
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-white">{tier.label}</span>
                    <span className="text-xs text-neutral-500">·</span>
                    <span className="font-mono tabular-nums text-xs text-neutral-300">
                      {tier.perClick} VYRO / click
                    </span>
                  </div>
                  <p className="mt-1 font-mono tabular-nums text-xs text-neutral-400">
                    {tier.price === 0 ? 'Free' : `${tier.price.toLocaleString()} VYRO`}
                  </p>
                </div>

                {isOwned ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-300 whitespace-nowrap">
                    <Check className="w-3.5 h-3.5" />
                    {profile.boostLevel === tier.level ? 'Active' : 'Unlocked'}
                  </span>
                ) : isNext ? (
                  <button
                    type="button"
                    disabled={!canAfford || purchasingLevel !== null}
                    onClick={() => void handleBuy(tier.level)}
                    className="h-10 px-4 rounded-xl bg-white text-black text-xs font-semibold whitespace-nowrap hover:bg-neutral-200 disabled:bg-neutral-800 disabled:text-neutral-500 disabled:cursor-not-allowed cursor-pointer"
                  >
                    {purchasingLevel === tier.level
                      ? 'Validating...'
                      : canAfford
                        ? 'Upgrade'
                        : 'Insufficient'}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-neutral-500 whitespace-nowrap">
                    <Lock className="w-3.5 h-3.5" />
                    Locked
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
