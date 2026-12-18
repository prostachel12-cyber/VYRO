import { useEffect, useState } from 'react';
import { Check, Copy, Share2 } from 'lucide-react';
import type { ReferralEntry } from '../shared/vyro.ts';
import { api, ApiError } from '../lib/api.ts';
import { openTelegramUrl, triggerHaptic } from '../lib/telegram.ts';
import { Avatar } from './Avatar.tsx';

export function ReferralView() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [data, setData] = useState<{
    referralCode: string;
    referralLink: string | null;
    totalInvited: number;
    totalEarned: number;
    rewardPerInvite: number;
    referrals: ReferralEntry[];
  } | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getReferrals()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Unable to load referrals.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCopy() {
    if (!data?.referralLink) return;
    try {
      await navigator.clipboard.writeText(data.referralLink);
      setCopied(true);
      triggerHaptic('success');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard copy failed. Please copy the link manually.');
    }
  }

  function handleShare() {
    if (!data?.referralLink) return;
    const shareText = encodeURIComponent('Join VYRO on Telegram.');
    const url = encodeURIComponent(data.referralLink);
    openTelegramUrl(`https://t.me/share/url?url=${url}&text=${shareText}`);
  }

  return (
    <section className="w-full flex flex-col gap-5 animate-view-enter">
      <div>
        <h1 className="text-xl font-semibold text-white">Referral</h1>
        <p className="text-xs text-neutral-400 mt-1">
          Earn{' '}
          <span className="font-mono tabular-nums text-white">
            {data ? data.rewardPerInvite.toLocaleString() : '2,000'} VYRO
          </span>{' '}
          for each verified new player via your Telegram deep link.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-neutral-800 bg-neutral-950 p-3.5 text-xs text-neutral-300">
          {error}
        </div>
      )}

      {loading || !data ? (
        <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-6 text-xs text-neutral-400">
          Loading referral stats...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4">
              <p className="text-xs text-neutral-400">Verified invites</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-white">
                {data.totalInvited.toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4">
              <p className="text-xs text-neutral-400">Referral earnings</p>
              <p className="mt-1.5 font-mono tabular-nums text-2xl font-semibold text-white">
                {data.totalEarned.toLocaleString()}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-neutral-400">Your Telegram deep link</span>
              <span className="font-mono text-neutral-500">{data.referralCode}</span>
            </div>

            {data.referralLink ? (
              <>
                <div className="rounded-xl border border-neutral-800 bg-black px-3 py-2.5 font-mono text-xs text-neutral-300 break-all">
                  {data.referralLink}
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleCopy()}
                    className="h-11 rounded-xl border border-neutral-700 bg-black text-white text-xs font-semibold flex items-center justify-center gap-2 hover:border-neutral-500 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copied ? 'Copied' : 'Copy Link'}
                  </button>
                  <button
                    type="button"
                    onClick={handleShare}
                    className="h-11 rounded-xl bg-white text-black text-xs font-semibold flex items-center justify-center gap-2 hover:bg-neutral-200 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Invite
                  </button>
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-neutral-800 bg-black p-3 text-xs text-neutral-400">
                TELEGRAM_BOT_USERNAME is not configured on the server yet, so the t.me deep link cannot be generated.
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-4">
            <h2 className="text-sm font-semibold text-white mb-3">Invited Players</h2>
            {data.referrals.length === 0 ? (
              <p className="text-xs text-neutral-500">No verified referrals yet.</p>
            ) : (
              <div className="divide-y divide-neutral-900">
                {data.referrals.map((entry) => {
                  const fullName = `${entry.firstName} ${entry.lastName}`.trim() || 'Telegram User';
                  return (
                    <div key={entry.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <Avatar
                          photoUrl={entry.photoUrl}
                          firstName={entry.firstName}
                          lastName={entry.lastName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-white truncate">{fullName}</p>
                          <p className="text-xs text-neutral-500 truncate">
                            {entry.username ? `@${entry.username}` : 'No username'}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-medium text-white shrink-0">
                        +{entry.reward.toLocaleString()} VYRO
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
