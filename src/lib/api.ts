import type {
  EventItem,
  LeaderboardEntry,
  PlayerProfile,
  ReferralEntry,
  SystemConfigStatus,
  TaskItem,
} from '../shared/vyro.ts';

// Session token lives strictly in memory (never stored in localStorage)
let sessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  sessionToken = token;
}

export function getSessionToken(): string | null {
  return sessionToken;
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (sessionToken) {
    headers.set('Authorization', `Bearer ${sessionToken}`);
  }

  const response = await fetch(path, {
    ...options,
    headers,
  });

  const data = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    throw new ApiError(
      response.status,
      typeof data.error === 'string' ? data.error : `Request failed (${response.status})`
    );
  }
  return data as T;
}

export const api = {
  getStatus: () => request<SystemConfigStatus>('/api/status'),

  authTelegram: (initData: string) =>
    request<{ token: string; profile: PlayerProfile; maintenanceMode: boolean }>('/api/auth/telegram', {
      method: 'POST',
      body: JSON.stringify({ initData }),
    }),

  getMe: () => request<{ profile: PlayerProfile; maintenanceMode: boolean }>('/api/me'),

  mineClick: (requestId: string) =>
    request<{ earned: number; profile: PlayerProfile }>('/api/mine/click', {
      method: 'POST',
      body: JSON.stringify({ requestId }),
    }),

  purchaseBoost: (targetLevel: number) =>
    request<{ profile: PlayerProfile }>('/api/boost/upgrade', {
      method: 'POST',
      body: JSON.stringify({ targetLevel }),
    }),

  claimDailyReward: () =>
    request<{ claimedDay: number; rewardAmount: number; profile: PlayerProfile }>('/api/daily/claim', {
      method: 'POST',
    }),

  getTasks: () => request<{ tasks: TaskItem[] }>('/api/tasks'),

  verifyTask: (taskId: number) =>
    request<{ verified: boolean; reward: number; profile: PlayerProfile; tasks: TaskItem[] }>(
      `/api/tasks/${taskId}/verify`,
      { method: 'POST' }
    ),

  getReferrals: () =>
    request<{
      referralCode: string;
      referralLink: string | null;
      totalInvited: number;
      totalEarned: number;
      rewardPerInvite: number;
      referrals: ReferralEntry[];
    }>('/api/referral'),

  getEvents: () => request<{ events: EventItem[] }>('/api/events'),

  joinEvent: (eventId: number) =>
    request<{ events: EventItem[] }>(`/api/events/${eventId}/join`, {
      method: 'POST',
    }),

  getLeaderboard: () =>
    request<{
      cycleId: number;
      startedAt: string;
      nextSettlementAt: string;
      lastSettledAt: string | null;
      myRank: number | null;
      entries: LeaderboardEntry[];
    }>('/api/leaderboard'),

  updateNotificationPrefs: (prefs: {
    dailyReward?: boolean;
    newTasks?: boolean;
    boostAvailable?: boolean;
    leaderboardResults?: boolean;
    telegramWriteAccess?: boolean;
  }) =>
    request<{ profile: PlayerProfile }>('/api/notifications/preferences', {
      method: 'POST',
      body: JSON.stringify(prefs),
    }),

  admin: {
    getOverview: () =>
      request<{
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
      }>('/api/admin/overview'),

    getPlayers: (q: string) =>
      request<{
        players: Array<{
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
        }>;
      }>(`/api/admin/players?q=${encodeURIComponent(q)}`),

    setBan: (playerId: number, banned: boolean) =>
      request<{ ok: boolean }>(`/api/admin/players/${playerId}/ban`, {
        method: 'POST',
        body: JSON.stringify({ banned }),
      }),

    setMaintenance: (enabled: boolean) =>
      request<{ maintenanceMode: boolean }>('/api/admin/maintenance', {
        method: 'POST',
        body: JSON.stringify({ enabled }),
      }),

    createTask: (payload: {
      title: string;
      channelName: string;
      channelUrl: string;
      channelUsername: string;
      reward: number;
    }) =>
      request('/api/admin/tasks', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),

    updateTask: (
      taskId: number,
      payload: {
        title?: string;
        channelName?: string;
        channelUrl?: string;
        channelUsername?: string;
        reward?: number;
        isActive?: boolean;
      }
    ) =>
      request(`/api/admin/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),

    deleteTask: (taskId: number) =>
      request(`/api/admin/tasks/${taskId}`, {
        method: 'DELETE',
      }),

    settleLeaderboard: () =>
      request<{
        settled: { settledCycleId: number; winnersCount: number; totalPaid: number } | null;
      }>('/api/admin/leaderboard/settle', {
        method: 'POST',
      }),
  },
};
