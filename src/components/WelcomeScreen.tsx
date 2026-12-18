import { VyroLogo } from './VyroLogo.tsx';
import type { SystemConfigStatus } from '../shared/vyro.ts';

interface WelcomeScreenProps {
  onStart: () => void;
  loading: boolean;
  error: string | null;
  status: SystemConfigStatus | null;
}

export function WelcomeScreen({ onStart, loading, error, status }: WelcomeScreenProps) {
  return (
    <main className="min-h-dvh w-full bg-black text-white flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full max-w-sm flex flex-col items-center text-center animate-view-enter">
        <div className="mb-8 text-white">
          <VyroLogo size={76} />
        </div>

        <h1 className="text-2xl sm:text-3xl font-semibold tracking-[0.14em] text-white mb-10">
          WELCOME TO VYRO
        </h1>

        <button
          type="button"
          onClick={onStart}
          disabled={loading}
          className="w-full h-14 rounded-2xl bg-white text-black font-semibold text-sm tracking-[0.16em] transition-transform duration-150 active:scale-[0.98] hover:bg-neutral-200 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          {loading ? 'CONNECTING...' : 'START'}
        </button>

        {error && (
          <div
            role="alert"
            className="mt-6 w-full rounded-xl border border-neutral-800 bg-neutral-950 p-4 text-left text-xs leading-relaxed text-neutral-300"
          >
            <p className="font-semibold text-white mb-1">Authentication Required</p>
            <p>{error}</p>
            {status && !status.telegramBotConfigured && (
              <p className="mt-2 text-neutral-400">
                Server status: TELEGRAM_BOT_TOKEN is not configured yet.
              </p>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
