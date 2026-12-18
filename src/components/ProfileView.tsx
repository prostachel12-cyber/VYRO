import { Shield } from 'lucide-react';
import type { PlayerProfile } from '../shared/vyro.ts';
import { Avatar } from './Avatar.tsx';

interface ProfileViewProps {
  profile: PlayerProfile;
  onOpenAdmin: () => void;
}

export function ProfileView({ profile, onOpenAdmin }: ProfileViewProps) {
  const fullName = `${profile.firstName} ${profile.lastName}`.trim() || 'Telegram User';

  return (
    <section className="w-full flex flex-col gap-5 animate-view-enter">
      <div>
        <h1 className="text-xl font-semibold text-white">Profile</h1>
      </div>

      <div className="rounded-2xl border border-neutral-800 bg-neutral-950 p-6 flex flex-col items-center text-center">
        <Avatar
          photoUrl={profile.photoUrl}
          firstName={profile.firstName}
          lastName={profile.lastName}
          size="lg"
        />
        <h2 className="mt-4 text-lg font-semibold text-white">{fullName}</h2>
        <p className="mt-1 text-xs text-neutral-400">
          {profile.username ? `@${profile.username}` : 'No Telegram username'}
        </p>
      </div>

      <div className="rounded-2xl border border-neutral-800 bg-neutral-950 divide-y divide-neutral-900">
        <div className="p-4 flex items-center justify-between gap-4">
          <span className="text-xs text-neutral-400">VYRO balance</span>
          <span className="font-mono tabular-nums text-sm font-semibold text-white">
            {profile.balance.toLocaleString()} VYRO
          </span>
        </div>
        <div className="p-4 flex items-center justify-between gap-4">
          <span className="text-xs text-neutral-400">Boost level</span>
          <span className="font-mono tabular-nums text-sm font-semibold text-white">
            Level {profile.boostLevel} ({profile.perClick} / click)
          </span>
        </div>
        <div className="p-4 flex items-center justify-between gap-4">
          <span className="text-xs text-neutral-400">Total clicks</span>
          <span className="font-mono tabular-nums text-sm font-semibold text-white">
            {profile.totalClicks.toLocaleString()}
          </span>
        </div>
      </div>

      {profile.isOwner && (
        <button
          type="button"
          onClick={onOpenAdmin}
          className="h-12 w-full rounded-xl border border-neutral-700 bg-white text-black text-xs font-semibold flex items-center justify-center gap-2 hover:bg-neutral-200 cursor-pointer"
        >
          <Shield className="w-4 h-4" />
          Open Owner Admin Panel
        </button>
      )}
    </section>
  );
}
