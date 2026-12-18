import { useEffect, useState } from 'react';
import { Bell, Calendar, Pickaxe, Trophy, User, Users, CheckSquare } from 'lucide-react';
import type { AppTab, PlayerProfile, SystemConfigStatus } from './shared/vyro.ts';
import { api, ApiError, setSessionToken } from './lib/api.ts';
import { getTelegramWebApp, initTelegramWebApp } from './lib/telegram.ts';
import { VyroLogo } from './components/VyroLogo.tsx';
import { WelcomeScreen } from './components/WelcomeScreen.tsx';
import { MineView } from './components/MineView.tsx';
import { TasksView } from './components/TasksView.tsx';
import { EventsView } from './components/EventsView.tsx';
import { ReferralView } from './components/ReferralView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { BoostSheet } from './components/BoostSheet.tsx';
import { DailyRewardSheet } from './components/DailyRewardSheet.tsx';
import { LeaderboardModal } from './components/LeaderboardModal.tsx';
import { NotificationsSheet } from './components/NotificationsSheet.tsx';
import { AdminPanelSheet } from './components/AdminPanelSheet.tsx';

export default function App() {
  const [entered, setEntered] = useState(false);
  const [activeTab, setActiveTab] = useState<AppTab>('mine');
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [status, setStatus] = useState<SystemConfigStatus | null>(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [boostOpen, setBoostOpen] = useState(false);
  const [dailyOpen, setDailyOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);

  useEffect(() => {
    initTelegramWebApp();
    api
      .getStatus()
      .then((res) => {
        setStatus(res);
        setMaintenanceMode(res.maintenanceMode);
      })
      .catch(() => {
        // Ignore status preload error
      });
  }, []);

  async function handleStart() {
    setAuthError(null);
    setAuthLoading(true);
    try {
      const tg = getTelegramWebApp();
      const initData = tg?.initData?.trim() || '';
      if (!initData) {
        setAuthError(
          'Telegram Mini App initData was not detected. Open VYRO inside Telegram to authenticate securely.'
        );
        return;
      }

      const res = await api.authTelegram(initData);
      setSessionToken(res.token);
      setProfile(res.profile);
      setMaintenanceMode(res.maintenanceMode);
      setActiveTab('mine');
      setEntered(true);
    } catch (err) {
      setAuthError(err instanceof ApiError ? err.message : 'Unable to authenticate with Telegram.');
    } finally {
      setAuthLoading(false);
    }
  }

  if (!entered || !profile) {
    return (
      <WelcomeScreen
        onStart={() => void handleStart()}
        loading={authLoading}
        error={authError}
        status={status}
      />
    );
  }

  if (profile.isBanned) {
    return (
      <main className="min-h-dvh w-full bg-black text-white flex items-center justify-center px-6">
        <div className="w-full max-w-sm rounded-3xl border border-neutral-800 bg-neutral-950 p-6 text-center">
          <VyroLogo size={48} />
          <h1 className="mt-5 text-lg font-semibold text-white">Account Suspended</h1>
          <p className="mt-2 text-xs leading-relaxed text-neutral-400">
            Your VYRO account has been suspended by an administrator.
          </p>
        </div>
      </main>
    );
  }

  if (maintenanceMode && !profile.isOwner) {
    return (
      <main className="min-h-dvh w-full bg-black text-white flex items-center justify-center px-6">
        <div className="w-full max-w-sm rounded-3xl border border-neutral-800 bg-neutral-950 p-6 text-center">
          <VyroLogo size={48} />
          <h1 className="mt-5 text-lg font-semibold text-white">Maintenance in Progress</h1>
          <p className="mt-2 text-xs leading-relaxed text-neutral-400">
            VYRO is temporarily paused for maintenance. Please check back shortly.
          </p>
        </div>
      </main>
    );
  }

  const navItems: Array<{ id: AppTab; label: string; icon: typeof Pickaxe }> = [
    { id: 'mine', label: 'Mine', icon: Pickaxe },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare },
    { id: 'events', label: 'Events', icon: Calendar },
    { id: 'referral', label: 'Referral', icon: Users },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="min-h-dvh w-full bg-black text-white flex flex-col">
      {/* Compact Monochrome Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-black/90 backdrop-blur-md border-b border-neutral-900">
        <div className="w-full max-w-3xl mx-auto h-full px-4 flex items-center justify-between gap-4">
          <VyroLogo size={26} withWordmark />

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLeaderboardOpen(true)}
              aria-label="Open Leaderboard"
              className="h-10 px-3 rounded-xl border border-neutral-800 bg-neutral-950 text-xs font-medium text-neutral-200 hover:border-neutral-600 flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5" />
              Leaderboard
            </button>
            <button
              type="button"
              onClick={() => setNotificationsOpen(true)}
              aria-label="Open Notifications"
              className="w-10 h-10 rounded-xl border border-neutral-800 bg-neutral-950 text-neutral-300 hover:border-neutral-600 hover:text-white flex items-center justify-center cursor-pointer"
            >
              <Bell className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Scrollable Content */}
      <main className="flex-1 w-full max-w-3xl mx-auto px-4 pt-5 pb-24">
        {maintenanceMode && profile.isOwner && (
          <div className="mb-4 rounded-xl border border-neutral-700 bg-neutral-950 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
            <span className="text-neutral-300">Maintenance mode is ON (visible only to owner)</span>
            <button
              type="button"
              onClick={() => setAdminOpen(true)}
              className="font-semibold text-white underline cursor-pointer"
            >
              Manage
            </button>
          </div>
        )}

        {activeTab === 'mine' && (
          <MineView
            profile={profile}
            onProfileUpdate={setProfile}
            onOpenBoost={() => setBoostOpen(true)}
            onOpenDaily={() => setDailyOpen(true)}
            onOpenLeaderboard={() => setLeaderboardOpen(true)}
          />
        )}
        {activeTab === 'tasks' && <TasksView onProfileUpdate={setProfile} />}
        {activeTab === 'events' && <EventsView />}
        {activeTab === 'referral' && <ReferralView />}
        {activeTab === 'profile' && (
          <ProfileView profile={profile} onOpenAdmin={() => setAdminOpen(true)} />
        )}
      </main>

      {/* Strictly 5-Item Bottom Navigation (Mine, Tasks, Events, Referral, Profile) */}
      <nav
        aria-label="Primary Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 h-16 bg-black/95 backdrop-blur-md border-t border-neutral-900"
      >
        <div className="w-full max-w-3xl mx-auto h-full grid grid-cols-5">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors cursor-pointer ${
                  isActive ? 'text-white' : 'text-neutral-500 hover:text-neutral-300'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.2 : 1.75} />
                <span className="text-[11px] font-medium tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Sheets & Modals */}
      <BoostSheet
        open={boostOpen}
        onClose={() => setBoostOpen(false)}
        profile={profile}
        onProfileUpdate={setProfile}
      />
      <DailyRewardSheet
        open={dailyOpen}
        onClose={() => setDailyOpen(false)}
        profile={profile}
        onProfileUpdate={setProfile}
      />
      <LeaderboardModal
        open={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        currentTelegramId={profile.telegramId}
      />
      <NotificationsSheet
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        profile={profile}
        status={status}
        onProfileUpdate={setProfile}
      />
      {profile.isOwner && (
        <AdminPanelSheet
          open={adminOpen}
          onClose={() => setAdminOpen(false)}
          onMaintenanceChange={setMaintenanceMode}
        />
      )}
    </div>
  );
}
