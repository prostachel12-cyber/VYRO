import { useEffect, useState } from 'react';
import { X, Trash2 } from 'lucide-react';
import { api, ApiError } from '../lib/api.ts';
import { Avatar } from './Avatar.tsx';

interface AdminPanelSheetProps {
  open: boolean;
  onClose: () => void;
  onMaintenanceChange: (enabled: boolean) => void;
}

type AdminTab = 'overview' | 'players' | 'tasks' | 'leaderboard';

export function AdminPanelSheet({ open, onClose, onMaintenanceChange }: AdminPanelSheetProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const [overview, setOverview] = useState<{
    stats: {
      totalPlayers: number;
      bannedPlayers: number;
      activeToday: number;
      totalClicks: number;
      totalBalance: number;
      taskCompletions: number;
      totalReferrals: number;
      maintenanceMode: boolean;
    };
    tasks: Array<{
      id: number;
      title: string;
      channelName: string;
      channelUrl: string;
      channelUsername: string;
      reward: number;
      isActive: boolean;
    }>;
    cycles: Array<{
      id: number;
      started_at: string;
      next_settlement_at: string;
      settled_at: string | null;
      total_paid: number;
      winners_count: number;
    }>;
  } | null>(null);

  const [playersQuery, setPlayersQuery] = useState('');
  const [players, setPlayers] = useState<
    Array<{
      id: number;
      telegramId: string;
      firstName: string;
      lastName: string;
      username: string;
      photoUrl: string;
      balance: number;
      boostLevel: number;
      totalClicks: number;
      isBanned: boolean;
      isOwner: boolean;
    }>
  >([]);

  // New task form state
  const [newTitle, setNewTitle] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelUrl, setNewChannelUrl] = useState('');
  const [newChannelUsername, setNewChannelUsername] = useState('');
  const [newReward, setNewReward] = useState('1000');

  async function refreshOverview() {
    const data = await api.admin.getOverview();
    setOverview(data);
    onMaintenanceChange(data.stats.maintenanceMode);
  }

  async function refreshPlayers(q: string) {
    const res = await api.admin.getPlayers(q);
    setPlayers(res.players);
  }

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([api.admin.getOverview(), api.admin.getPlayers('')])
      .then(([ov, pl]) => {
        if (!active) return;
        setOverview(ov);
        setPlayers(pl.players);
        onMaintenanceChange(ov.stats.maintenanceMode);
      })
      .catch((err) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Admin access denied.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  async function handleToggleMaintenance() {
    if (!overview) return;
    setError(null);
    setActionMsg(null);
    try {
      const next = !overview.stats.maintenanceMode;
      await api.admin.setMaintenance(next);
      await refreshOverview();
      setActionMsg(`Maintenance mode turned ${next ? 'ON' : 'OFF'}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to toggle maintenance.');
    }
  }

  async function handleBanToggle(playerId: number, currentBanned: boolean) {
    setError(null);
    setActionMsg(null);
    try {
      await api.admin.setBan(playerId, !currentBanned);
      await refreshPlayers(playersQuery);
      await refreshOverview();
      setActionMsg(!currentBanned ? 'Player banned.' : 'Player unbanned.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed.');
    }
  }

  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setActionMsg(null);
    try {
      await api.admin.createTask({
        title: newTitle,
        channelName: newChannelName,
        channelUrl: newChannelUrl,
        channelUsername: newChannelUsername,
        reward: Number(newReward),
      });
      setNewTitle('');
      setNewChannelName('');
      setNewChannelUrl('');
      setNewChannelUsername('');
      setNewReward('1000');
      await refreshOverview();
      setActionMsg('Task created.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create task.');
    }
  }

  async function handleToggleTaskActive(taskId: number, currentActive: boolean) {
    setError(null);
    try {
      await api.admin.updateTask(taskId, { isActive: !currentActive });
      await refreshOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update task.');
    }
  }

  async function handleDeleteTask(taskId: number) {
    setError(null);
    try {
      await api.admin.deleteTask(taskId);
      await refreshOverview();
      setActionMsg('Task deleted.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to delete task.');
    }
  }

  async function handleSettleLeaderboard() {
    setError(null);
    setActionMsg(null);
    try {
      const res = await api.admin.settleLeaderboard();
      await refreshOverview();
      setActionMsg(
        res.settled
          ? `Settled Cycle #${res.settled.settledCycleId}: ${res.settled.winnersCount} winners paid ${res.settled.totalPaid.toLocaleString()} VYRO.`
          : 'No cycle settled.'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to settle leaderboard.');
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Owner Admin Panel"
    >
      <div className="w-full max-w-2xl rounded-t-3xl sm:rounded-3xl border border-neutral-800 bg-neutral-950 p-5 sm:p-6 max-h-[92dvh] flex flex-col animate-view-enter">
        <div className="flex items-center justify-between pb-4 border-b border-neutral-900 shrink-0">
          <div>
            <h2 className="text-lg font-semibold text-white">Owner Admin Panel</h2>
            <p className="text-xs text-neutral-400 mt-0.5">Verified Telegram Owner Controls</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Admin Panel"
            className="w-11 h-11 rounded-full border border-neutral-800 flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Admin Section Tabs */}
        <div className="grid grid-cols-4 gap-1.5 py-3 border-b border-neutral-900 shrink-0">
          {(['overview', 'players', 'tasks', 'leaderboard'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`h-9 rounded-xl text-xs font-medium capitalize transition-colors cursor-pointer ${
                tab === t
                  ? 'bg-white text-black'
                  : 'bg-black text-neutral-400 border border-neutral-800 hover:text-white'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-neutral-700 bg-black p-3 text-xs text-neutral-200 shrink-0">
            {error}
          </div>
        )}
        {actionMsg && (
          <div className="mt-3 rounded-xl border border-neutral-700 bg-black p-3 text-xs text-white shrink-0">
            {actionMsg}
          </div>
        )}

        <div className="flex-1 overflow-y-auto pt-4">
          {loading || !overview ? (
            <p className="py-10 text-center text-xs text-neutral-400">Loading admin console...</p>
          ) : tab === 'overview' ? (
            <div className="flex flex-col gap-4">
              <div className="rounded-2xl border border-neutral-800 bg-black p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-white">Maintenance Mode</p>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    {overview.stats.maintenanceMode
                      ? 'ON · Players cannot mine or claim rewards'
                      : 'OFF · All gameplay endpoints active'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleMaintenance()}
                  className={`h-10 px-4 rounded-xl text-xs font-semibold cursor-pointer ${
                    overview.stats.maintenanceMode
                      ? 'bg-white text-black'
                      : 'border border-neutral-700 bg-neutral-900 text-white'
                  }`}
                >
                  {overview.stats.maintenanceMode ? 'TURN OFF' : 'TURN ON'}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-neutral-800 bg-black p-3.5">
                  <p className="text-[11px] text-neutral-400">Total players</p>
                  <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-white">
                    {overview.stats.totalPlayers.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-2xl border border-neutral-800 bg-black p-3.5">
                  <p className="text-[11px] text-neutral-400">Active today</p>
                  <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-white">
                    {overview.stats.activeToday.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-2xl border border-neutral-800 bg-black p-3.5">
                  <p className="text-[11px] text-neutral-400">Banned players</p>
                  <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-white">
                    {overview.stats.bannedPlayers.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-2xl border border-neutral-800 bg-black p-3.5">
                  <p className="text-[11px] text-neutral-400">Total clicks</p>
                  <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-white">
                    {overview.stats.totalClicks.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-2xl border border-neutral-800 bg-black p-3.5">
                  <p className="text-[11px] text-neutral-400">Task completions</p>
                  <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-white">
                    {overview.stats.taskCompletions.toLocaleString()}
                  </p>
                </div>
                <div className="rounded-2xl border border-neutral-800 bg-black p-3.5">
                  <p className="text-[11px] text-neutral-400">Verified referrals</p>
                  <p className="mt-1 font-mono tabular-nums text-lg font-semibold text-white">
                    {overview.stats.totalReferrals.toLocaleString()}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl border border-neutral-800 bg-black p-4">
                <p className="text-xs text-neutral-400">Total VYRO Supply Across Accounts</p>
                <p className="mt-1 font-mono tabular-nums text-xl font-semibold text-white">
                  {overview.stats.totalBalance.toLocaleString()} VYRO
                </p>
              </div>
            </div>
          ) : tab === 'players' ? (
            <div className="flex flex-col gap-3">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void refreshPlayers(playersQuery);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={playersQuery}
                  onChange={(e) => setPlayersQuery(e.target.value)}
                  placeholder="Search by Telegram ID, name, or @username"
                  className="flex-1 h-10 rounded-xl border border-neutral-800 bg-black px-3 text-xs text-white placeholder:text-neutral-600 focus:outline-none focus:border-neutral-500"
                />
                <button
                  type="submit"
                  className="h-10 px-4 rounded-xl bg-white text-black text-xs font-semibold cursor-pointer"
                >
                  Search
                </button>
              </form>

              <div className="divide-y divide-neutral-900 rounded-2xl border border-neutral-800 bg-black px-3">
                {players.map((p) => {
                  const fullName = `${p.firstName} ${p.lastName}`.trim() || 'Telegram User';
                  return (
                    <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar
                          photoUrl={p.photoUrl}
                          firstName={p.firstName}
                          lastName={p.lastName}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-white truncate">
                            {fullName} {p.isOwner ? '(Owner)' : ''} {p.isBanned ? '· BANNED' : ''}
                          </p>
                          <p className="font-mono text-[11px] text-neutral-500 truncate">
                            ID {p.telegramId} · {p.username ? `@${p.username}` : 'no handle'} ·{' '}
                            {p.balance.toLocaleString()} VYRO
                          </p>
                        </div>
                      </div>
                      {!p.isOwner && (
                        <button
                          type="button"
                          onClick={() => void handleBanToggle(p.id, p.isBanned)}
                          className={`h-8 px-3 rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer ${
                            p.isBanned
                              ? 'border border-neutral-600 bg-neutral-900 text-white'
                              : 'bg-white text-black'
                          }`}
                        >
                          {p.isBanned ? 'UNBAN' : 'BAN'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ) : tab === 'tasks' ? (
            <div className="flex flex-col gap-4">
              <form
                onSubmit={(e) => void handleCreateTask(e)}
                className="rounded-2xl border border-neutral-800 bg-black p-4 flex flex-col gap-2.5"
              >
                <p className="text-xs font-semibold text-white">Add Telegram Channel Task</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    required
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    placeholder="Task title"
                    className="h-10 rounded-xl border border-neutral-800 bg-neutral-950 px-3 text-xs text-white placeholder:text-neutral-600"
                  />
                  <input
                    required
                    value={newChannelName}
                    onChange={(e) => setNewChannelName(e.target.value)}
                    placeholder="Channel name (e.g. VYRO)"
                    className="h-10 rounded-xl border border-neutral-800 bg-neutral-950 px-3 text-xs text-white placeholder:text-neutral-600"
                  />
                  <input
                    required
                    value={newChannelUrl}
                    onChange={(e) => setNewChannelUrl(e.target.value)}
                    placeholder="https://t.me/channel"
                    className="h-10 rounded-xl border border-neutral-800 bg-neutral-950 px-3 text-xs text-white placeholder:text-neutral-600"
                  />
                  <input
                    required
                    value={newChannelUsername}
                    onChange={(e) => setNewChannelUsername(e.target.value)}
                    placeholder="@channelusername"
                    className="h-10 rounded-xl border border-neutral-800 bg-neutral-950 px-3 text-xs text-white placeholder:text-neutral-600"
                  />
                </div>
                <div className="flex gap-2.5">
                  <input
                    required
                    type="number"
                    min={0}
                    value={newReward}
                    onChange={(e) => setNewReward(e.target.value)}
                    placeholder="Reward VYRO"
                    className="w-36 h-10 rounded-xl border border-neutral-800 bg-neutral-950 px-3 font-mono text-xs text-white"
                  />
                  <button
                    type="submit"
                    className="flex-1 h-10 rounded-xl bg-white text-black text-xs font-semibold cursor-pointer"
                  >
                    Create Task
                  </button>
                </div>
              </form>

              <div className="divide-y divide-neutral-900 rounded-2xl border border-neutral-800 bg-black px-4">
                {overview.tasks.map((t) => (
                  <div key={t.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">
                        {t.channelName} · {t.title}
                      </p>
                      <p className="font-mono text-[11px] text-neutral-500 truncate">
                        {t.channelUsername} · +{t.reward.toLocaleString()} VYRO ·{' '}
                        {t.isActive ? 'Active' : 'Paused'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleTaskActive(t.id, t.isActive)}
                        className="h-8 px-3 rounded-lg border border-neutral-700 bg-neutral-900 text-[11px] text-white cursor-pointer"
                      >
                        {t.isActive ? 'Pause' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete ${t.title}`}
                        onClick={() => void handleDeleteTask(t.id)}
                        className="w-8 h-8 rounded-lg border border-neutral-800 flex items-center justify-center text-neutral-400 hover:text-white cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div className="rounded-2xl border border-neutral-800 bg-black p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-white">24-Hour Leaderboard Payouts</p>
                  <p className="text-xs text-neutral-400 mt-0.5">
                    Settle current Top 100 cycle immediately and open next 24h cycle.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSettleLeaderboard()}
                  className="h-10 px-4 rounded-xl bg-white text-black text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  Settle Now
                </button>
              </div>

              <div className="divide-y divide-neutral-900 rounded-2xl border border-neutral-800 bg-black px-4">
                {overview.cycles.map((c) => (
                  <div key={c.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-white">Cycle #{c.id}</p>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        {c.settled_at
                          ? `Settled · ${c.winners_count} winners`
                          : `Active · Next payout ${new Date(c.next_settlement_at).toLocaleString()}`}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-xs text-white">
                      {c.total_paid.toLocaleString()} VYRO
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
