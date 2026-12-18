import { useEffect, useState } from 'react';
import { Check, Lock } from 'lucide-react';
import type { EventItem } from '../shared/vyro.ts';
import { api, ApiError } from '../lib/api.ts';
import { triggerHaptic } from '../lib/telegram.ts';

export function EventsView() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [joiningId, setJoiningId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    api
      .getEvents()
      .then((res) => {
        if (active) setEvents(res.events);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Unable to load events.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleJoin(eventId: number) {
    setError(null);
    setJoiningId(eventId);
    try {
      const res = await api.joinEvent(eventId);
      setEvents(res.events);
      triggerHaptic('success');
    } catch (err) {
      triggerHaptic('error');
      setError(err instanceof ApiError ? err.message : 'Could not join event.');
    } finally {
      setJoiningId(null);
    }
  }

  return (
    <section className="w-full flex flex-col gap-5 animate-view-enter">
      <div>
        <h1 className="text-xl font-semibold text-white">Events</h1>
        <p className="text-xs text-neutral-400 mt-1">
          Free participation only · No paid bids, entry fees, VYRO deductions, or commissions.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-neutral-800 bg-neutral-950 p-3.5 text-xs text-neutral-300">
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-6 text-xs text-neutral-400">
          Loading events...
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {events.map((ev) => {
            const isDisabledPrize = ev.type === 'real_prize_disabled' || !ev.allowParticipation;
            return (
              <div
                key={ev.id}
                className={`rounded-2xl border p-4 flex flex-col gap-3.5 ${
                  isDisabledPrize
                    ? 'border-neutral-900 bg-neutral-950/60'
                    : 'border-neutral-800 bg-neutral-950'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-[11px] text-neutral-400">
                      <span>{ev.statusLabel}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {ev.participantCount.toLocaleString()} joined
                      </span>
                    </div>
                    <h2 className="mt-1.5 text-sm font-semibold text-white">{ev.title}</h2>
                  </div>
                </div>

                <p className="text-xs leading-relaxed text-neutral-400">{ev.description}</p>

                {isDisabledPrize ? (
                  <div className="h-11 rounded-xl border border-neutral-800 bg-black px-4 flex items-center justify-center gap-2 text-xs text-neutral-500">
                    <Lock className="w-3.5 h-3.5" />
                    Disabled until rules & organizer arrangements are verified
                  </div>
                ) : ev.joined ? (
                  <div className="h-11 rounded-xl border border-neutral-700 bg-black px-4 flex items-center justify-center gap-2 text-xs font-medium text-white">
                    <Check className="w-4 h-4" />
                    Participating (Free Entry)
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={joiningId !== null}
                    onClick={() => void handleJoin(ev.id)}
                    className="h-11 rounded-xl bg-white text-black text-xs font-semibold hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                  >
                    {joiningId === ev.id ? 'Joining...' : 'Join Free Event (0 VYRO)'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
