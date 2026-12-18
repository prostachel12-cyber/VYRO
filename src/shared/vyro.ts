export const DAILY_CLICK_LIMIT = 500;
export const OWNER_STARTING_BALANCE = 10_000_000_000;
export const REFERRAL_REWARD = 2_000;

export interface BoostTier {
  level: number;
  price: number;
  perClick: number;
  label: string;
}

export const BOOST_LEVELS: readonly BoostTier[] = [
  { level: 1, price: 0, perClick: 1, label: 'Level 1' },
  { level: 2, price: 1_000, perClick: 2, label: 'Level 2' },
  { level: 3, price: 3_000, perClick: 3, label: 'Level 3' },
  { level: 4, price: 5_000, perClick: 4, label: 'Level 4' },
  { level: 5, price: 10_000, perClick: 5, label: 'Level 5' },
] as const;

export const DAILY_REWARDS: readonly { day: number; reward: number }[] = [
  { day: 1, reward: 50 },
  { day: 2, reward: 100 },
  { day: 3, reward: 150 },
  { day: 4, reward: 200 },
  { day: 5, reward: 300 },
  { day: 6, reward: 400 },
  { day: 7, reward: 1_000 },
] as const;

export function getLeaderboardRewardForRank(rank: number): number {
  if (rank >= 1 && rank <= 3) return 10_000;
  if (rank >= 4 && rank <= 10) return 5_000;
  if (rank >= 11 && rank <= 100) return 1_000;
  return 0;
}

export function getPerClickForLevel(level: number): number {
  const tier = BOOST_LEVELS.find((b) => b.level === level);
  return tier ? tier.perClick : 1;
}

// Uzbekistan Time (UZT) is permanently UTC+5 with no Daylight Saving Time.
const UZT_OFFSET_MS = 5 * 60 * 60 * 1000;

export function getUzbekistanDateKey(nowMs: number = Date.now()): string {
  return new Date(nowMs + UZT_OFFSET_MS).toISOString().slice(0, 10);
}

export function getPreviousUzbekistanDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const utcMidnight = Date.UTC(y, m - 1, d);
  return new Date(utcMidnight - 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function getMsUntilUzbekistanMidnight(nowMs: number = Date.now()): number {
  const uztNow = nowMs + UZT_OFFSET_MS;
  const dayMs = 24 * 60 * 60 * 1000;
  const remainder = uztNow % dayMs;
  return dayMs - remainder;
}

export interface NotificationPrefs {
  dailyReward: boolean;
  newTasks: boolean;
  boostAvailable: boolean;
  leaderboardResults: boolean;
  telegramWriteAccess: boolean;
}

export interface PlayerProfile {
  id: number;
  telegramId: string;
  firstName: string;
  lastName: string;
  username: string;
  photoUrl: string;
  balance: number;
  boostLevel: number;
  perClick: number;
  totalClicks: number;
  dailyClicksUsed: number;
  dailyClicksRemaining: number;
  dailyResetDate: string;
  dailyStreak: number;
  lastDailyClaimDate: string | null;
  canClaimDailyReward: boolean;
  nextDailyRewardDay: number;
  nextDailyRewardAmount: number;
  referralCode: string;
  referralLink: string | null;
  isBanned: boolean;
  isOwner: boolean;
  notifications: NotificationPrefs;
}

export interface TaskItem {
  id: number;
  title: string;
  channelName: string;
  channelUrl: string;
  channelUsername: string;
  reward: number;
  isActive: boolean;
  completed: boolean;
  completedAt: string | null;
}

export interface EventItem {
  id: number;
  title: string;
  description: string;
  type: 'free_community' | 'real_prize_disabled';
  statusLabel: string;
  startsAt: string;
  endsAt: string;
  participantCount: number;
  joined: boolean;
  allowParticipation: boolean;
  disabledReason: string | null;
}

export interface ReferralEntry {
  id: number;
  firstName: string;
  lastName: string;
  username: string;
  photoUrl: string;
  reward: number;
  createdAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  telegramId: string;
  firstName: string;
  lastName: string;
  username: string;
  photoUrl: string;
  balance: number;
  dailyReward: number;
}

export interface SystemConfigStatus {
  telegramBotConfigured: boolean;
  telegramBotUsernameConfigured: boolean;
  ownerConfigured: boolean;
  maintenanceMode: boolean;
  botUsername: string | null;
}

export type AppTab = 'mine' | 'tasks' | 'events' | 'referral' | 'profile';
