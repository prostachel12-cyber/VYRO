import { useState } from 'react';
import { X } from 'lucide-react';
import type { PlayerProfile, SystemConfigStatus } from '../shared/vyro.ts';
import { api, ApiError } from '../lib/api.ts';
import { getTelegramWebApp, triggerHaptic } from '../lib/telegram.ts';

interface NotificationsSheetProps {
  open: boolean;
  onClose: () => void;
  profile: PlayerProfile;
  status: SystemConfigStatus | null;
  onProfileUpdate: (profile: PlayerProfile) => void;
}

export function NotificationsSheet({
  open,
  onClose,
  profile,
  status,
  onProfileUpdate,
}: NotificationsSheetProps) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const prefs = profile.notifications;

  async function togglePref(
    key: 'dailyReward' | 'newTasks' | 'boostAvailable' | 'leaderboardResults',
    nextValue: boolean
  ) {
    setError(null);
    setSaving(true);
    try {
      const res = await api.updateNotificationPrefs({ [key]: nextValue });
      onProfileUpdate(res.profile);
      triggerHaptic('light');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save preference.');
    } finally {
      setSaving(false);
    }
  }

  function requestTelegramPermission() {
    setError(null);
    const tg = getTelegramWebApp();
    if (!tg?.requestWriteAccess) {
      setError('Telegram write-access permission prompt is only available inside the Telegram Mini App.');
      return;
    }

    tg.requestWriteAccess((granted) => {
      void api
        .updateNotificationPrefs({ telegramWriteAccess: Boolean(granted) })
        .then((res) => {
          onProfileUpdate(res.profile);
          triggerHaptic(granted ? 'success' : 'error');
          if (!granted) {
            setError('Telegram notification permission was declined.');
          }
        })
        .catch(() => {
          setError('Failed to save Telegram permission status.');
        });
    });
  }

  const items: Array<{
    key: 'dailyReward' | 'newTasks' | 'boostAvailable' | 'leaderboardResults';
    label: string;
    description: string;
    checked: boolean;
  }> = [
    {
      key: 'dailyReward',
      label: 'Daily rewards',
      description: 'Notify when your next daily streak reward is ready.',
      checked: prefs.dailyReward,
    },
    {
      key: 'newTasks',
      label: 'New tasks',
      description: 'Notify when new VYRO channel tasks are published.',
      checked: prefs.newTasks,
    },
    {
      key: 'boostAvailable',
      label: 'Boost availability',
      description: 'Notify when your balance reaches the next boost tier.',
      checked: prefs.boostAvailable,
    },
    {
      key: 'leaderboardResults',
      label: 'Daily leaderboard results',
      description: 'Notify when 24-hour Top 100 payouts are credited.',
      checked: prefs.leaderboardResults,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Notification Preferences"
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-neutral-800 bg-neutral-950 p-6 max-h-[88dvh] overflow-y-auto animate-view-enter">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-lg font-semibold text-white">Notifications</h2>
            <p className="text-xs text-neutral-400 mt-0.5">
              Optional Telegram bot alerts respecting your permissions
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Notifications"
            className="w-11 h-11 rounded-full border border-neutral-800 flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mb-4 rounded-2xl border border-neutral-800 bg-black p-4 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-white">Telegram Write Access</p>
            <p className="text-[11px] text-neutral-400 mt-0.5">
              {!status?.telegramBotConfigured
                ? 'Bot token not configured on server'
                : prefs.telegramWriteAccess
                  ? 'Permission granted'
                  : 'Permission required to receive bot messages'}
            </p>
          </div>
          <button
            type="button"
            onClick={requestTelegramPermission}
            className="h-9 px-3.5 rounded-xl border border-neutral-700 bg-neutral-900 text-xs font-medium text-white hover:border-neutral-500 whitespace-nowrap cursor-pointer"
          >
            {prefs.telegramWriteAccess ? 'Granted' : 'Allow'}
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-neutral-700 bg-black p-3 text-xs text-neutral-300">
            {error}
          </div>
        )}

        <div className="divide-y divide-neutral-900 rounded-2xl border border-neutral-800 bg-black px-4">
          {items.map((item) => (
            <div key={item.key} className="py-3.5 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white">{item.label}</p>
                <p className="text-xs text-neutral-500 mt-0.5">{item.description}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={item.checked}
                aria-label={item.label}
                disabled={saving}
                onClick={() => void togglePref(item.key, !item.checked)}
                className={`w-12 h-7 rounded-full border transition-colors p-0.5 shrink-0 cursor-pointer ${
                  item.checked ? 'bg-white border-white' : 'bg-neutral-900 border-neutral-700'
                }`}
              >
                <span
                  className={`block w-5 h-5 rounded-full transition-transform ${
                    item.checked ? 'translate-x-5 bg-black' : 'translate-x-0 bg-neutral-400'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
