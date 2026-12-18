import crypto from 'node:crypto';
import { db } from './db.ts';
import {
  BOOST_LEVELS,
  DAILY_CLICK_LIMIT,
  DAILY_REWARDS,
  OWNER_STARTING_BALANCE,
  REFERRAL_REWARD,
  getLeaderboardRewardForRank,
  getPerClickForLevel,
  getPreviousUzbekistanDateKey,
  getUzbekistanDateKey,
  type EventItem,
  type LeaderboardEntry,
  type PlayerProfile,
  type ReferralEntry,
  type TaskItem,
} from '../src/shared/vyro.ts';
import {
  getOwnerTelegramId,
  getTelegramBotUsername,
  sendTelegramBotMessage,
  type VerifiedTelegramUser,
} from './telegramAuth.ts';

export class ServiceError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface UserRow {
  id: number;
  telegram_id: string;
  first_name: string;
  last_name: string;
  username: string;
  photo_url: string;
  balance: number;
  boost_level: number;
  total_clicks: number;
  daily_clicks_used: number;
  daily_reset_date: string;
  daily_streak: number;
  last_daily_claim_date: string | null;
  referral_code: string;
  referred_by_user_id: number | null;
  is_banned: number;
  owner_grant_applied: number;
  notify_daily_reward: number;
  notify_new_tasks: number;
  notify_boost_available: number;
  notify_leaderboard: number;
  telegram_write_access: number;
  last_click_ms: number;
}

export function isMaintenanceModeEnabled(): boolean {
  const row = db.prepare(`SELECT value FROM app_settings WHERE key = 'maintenance_mode'`).get() as
    | { value: string }
    | undefined;
  return row?.value === '1';
}

function isOwnerTelegramId(telegramId: string): boolean {
  const ownerId = getOwnerTelegramId();
  return Boolean(ownerId && telegramId === ownerId);
}

function computeNextDailyRewardInfo(user: UserRow, todayUzt: string): {
  canClaim: boolean;
  nextDay: number;
  nextAmount: number;
  effectiveStreak: number;
} {
  const yesterdayUzt = getPreviousUzbekistanDateKey(todayUzt);
  if (user.last_daily_claim_date === todayUzt) {
    const nextDay = user.daily_streak >= 7 ? 1 : user.daily_streak + 1;
    const rewardEntry = DAILY_REWARDS.find((d) => d.day === nextDay) ?? DAILY_REWARDS[0];
    return {
      canClaim: false,
      nextDay,
      nextAmount: rewardEntry.reward,
      effectiveStreak: user.daily_streak,
    };
  }

  let nextDay = 1;
  let effectiveStreak = 0;
  if (user.last_daily_claim_date === yesterdayUzt && user.daily_streak >= 1 && user.daily_streak < 7) {
    nextDay = user.daily_streak + 1;
    effectiveStreak = user.daily_streak;
  }

  const rewardEntry = DAILY_REWARDS.find((d) => d.day === nextDay) ?? DAILY_REWARDS[0];
  return {
    canClaim: true,
    nextDay,
    nextAmount: rewardEntry.reward,
    effectiveStreak,
  };
}

export function buildReferralLink(referralCode: string): string | null {
  const botUsername = getTelegramBotUsername();
  if (!botUsername) return null;
  return `https://t.me/${botUsername}?startapp=${encodeURIComponent(referralCode)}`;
}

export function mapUserToProfile(row: UserRow): PlayerProfile {
  const todayUzt = getUzbekistanDateKey();
  const clicksUsed = row.daily_reset_date === todayUzt ? row.daily_clicks_used : 0;
  const clicksRemaining = Math.max(0, DAILY_CLICK_LIMIT - clicksUsed);
  const dailyInfo = computeNextDailyRewardInfo(row, todayUzt);

  return {
    id: row.id,
    telegramId: row.telegram_id,
    firstName: row.first_name,
    lastName: row.last_name,
    username: row.username,
    photoUrl: row.photo_url,
    balance: row.balance,
    boostLevel: row.boost_level,
    perClick: getPerClickForLevel(row.boost_level),
    totalClicks: row.total_clicks,
    dailyClicksUsed: clicksUsed,
    dailyClicksRemaining: clicksRemaining,
    dailyResetDate: todayUzt,
    dailyStreak: dailyInfo.effectiveStreak,
    lastDailyClaimDate: row.last_daily_claim_date,
    canClaimDailyReward: dailyInfo.canClaim,
    nextDailyRewardDay: dailyInfo.nextDay,
    nextDailyRewardAmount: dailyInfo.nextAmount,
    referralCode: row.referral_code,
    referralLink: buildReferralLink(row.referral_code),
    isBanned: Boolean(row.is_banned),
    isOwner: isOwnerTelegramId(row.telegram_id),
    notifications: {
      dailyReward: Boolean(row.notify_daily_reward),
      newTasks: Boolean(row.notify_new_tasks),
      boostAvailable: Boolean(row.notify_boost_available),
      leaderboardResults: Boolean(row.notify_leaderboard),
      telegramWriteAccess: Boolean(row.telegram_write_access),
    },
  };
}

function generateUniqueReferralCode(): string {
  for (let i = 0; i < 8; i++) {
    const code = `ref_${crypto.randomBytes(5).toString('hex')}`;
    const existing = db.prepare(`SELECT id FROM users WHERE referral_code = ?`).get(code);
    if (!existing) return code;
  }
  return `ref_${crypto.randomBytes(8).toString('hex')}`;
}

export const authenticateTelegramPlayer = db.transaction((tgUser: VerifiedTelegramUser): PlayerProfile => {
  const todayUzt = getUzbekistanDateKey();
  const isOwner = isOwnerTelegramId(tgUser.id);
  const existing = db.prepare(`SELECT * FROM users WHERE telegram_id = ?`).get(tgUser.id) as UserRow | undefined;

  if (existing) {
    let newBalance = existing.balance;
    let grantApplied = existing.owner_grant_applied;
    if (isOwner && !grantApplied) {
      newBalance += OWNER_STARTING_BALANCE;
      grantApplied = 1;
    }

    const resetClicks = existing.daily_reset_date !== todayUzt ? 0 : existing.daily_clicks_used;
    const nextPhoto = tgUser.photoUrl || existing.photo_url;

    db.prepare(`
      UPDATE users
      SET first_name = ?,
          last_name = ?,
          username = ?,
          photo_url = ?,
          balance = ?,
          owner_grant_applied = ?,
          daily_clicks_used = ?,
          daily_reset_date = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      tgUser.firstName,
      tgUser.lastName,
      tgUser.username,
      nextPhoto,
      newBalance,
      grantApplied,
      resetClicks,
      todayUzt,
      existing.id
    );

    const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(existing.id) as UserRow;
    return mapUserToProfile(updated);
  }

  // Brand-new player creation
  const referralCode = generateUniqueReferralCode();
  const startParam = tgUser.startParam;
  let referrer: { id: number; telegram_id: string } | undefined;

  if (startParam) {
    const normalizedCode = startParam.startsWith('ref_') ? startParam : `ref_${startParam}`;
    referrer = db
      .prepare(`SELECT id, telegram_id FROM users WHERE referral_code = ? OR referral_code = ? LIMIT 1`)
      .get(startParam, normalizedCode) as { id: number; telegram_id: string } | undefined;

    if (referrer && referrer.telegram_id === tgUser.id) {
      referrer = undefined; // Prevent self-referral
    }
  }

  const initialBalance = isOwner ? OWNER_STARTING_BALANCE : 0;
  const ownerGrantFlag = isOwner ? 1 : 0;

  const insertResult = db
    .prepare(`
      INSERT INTO users (
        telegram_id, first_name, last_name, username, photo_url,
        balance, boost_level, total_clicks, daily_clicks_used, daily_reset_date,
        referral_code, referred_by_user_id, owner_grant_applied
      ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, 0, ?, ?, ?, ?)
    `)
    .run(
      tgUser.id,
      tgUser.firstName,
      tgUser.lastName,
      tgUser.username,
      tgUser.photoUrl,
      initialBalance,
      todayUzt,
      referralCode,
      referrer ? referrer.id : null,
      ownerGrantFlag
    );

  const newUserId = Number(insertResult.lastInsertRowid);

  if (referrer) {
    db.prepare(`
      INSERT INTO referrals (referrer_user_id, referred_user_id, reward)
      VALUES (?, ?, ?)
    `).run(referrer.id, newUserId, REFERRAL_REWARD);

    db.prepare(`
      UPDATE users
      SET balance = balance + ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(REFERRAL_REWARD, referrer.id);
  }

  const created = db.prepare(`SELECT * FROM users WHERE id = ?`).get(newUserId) as UserRow;
  return mapUserToProfile(created);
});

export function getPlayerProfileById(userId: number): PlayerProfile {
  const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow | undefined;
  if (!row) {
    throw new ServiceError(404, 'Player account not found.');
  }
  const todayUzt = getUzbekistanDateKey();
  if (row.daily_reset_date !== todayUzt) {
    db.prepare(`
      UPDATE users SET daily_clicks_used = 0, daily_reset_date = ?, updated_at = datetime('now') WHERE id = ?
    `).run(todayUzt, row.id);
    const refreshed = db.prepare(`SELECT * FROM users WHERE id = ?`).get(row.id) as UserRow;
    return mapUserToProfile(refreshed);
  }
  return mapUserToProfile(row);
}

function assertPlayableAccount(user: UserRow | undefined): UserRow {
  if (!user) {
    throw new ServiceError(404, 'Player account not found.');
  }
  if (user.is_banned) {
    throw new ServiceError(403, 'This account has been suspended by an administrator.');
  }
  if (isMaintenanceModeEnabled() && !isOwnerTelegramId(user.telegram_id)) {
    throw new ServiceError(503, 'VYRO is currently under maintenance. Please try again later.');
  }
  return user;
}

export const performMineClick = db.transaction((userId: number, requestId: string) => {
  if (!requestId || typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(requestId)) {
    throw new ServiceError(400, 'Invalid click request token.');
  }

  const user = assertPlayableAccount(
    db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow | undefined
  );

  // Deduplicate replay / double-click requests
  const existingReq = db.prepare(`SELECT request_id FROM click_requests WHERE request_id = ?`).get(requestId);
  if (existingReq) {
    throw new ServiceError(409, 'Duplicate click request ignored.');
  }

  const nowMs = Date.now();
  // Anti-automation interval guard (reject inhuman machine bursts < 55ms apart)
  if (user.last_click_ms > 0 && nowMs - user.last_click_ms < 55) {
    throw new ServiceError(429, 'Click rate too fast. Please tap naturally.');
  }

  const todayUzt = getUzbekistanDateKey(nowMs);
  const currentClicksUsed = user.daily_reset_date === todayUzt ? user.daily_clicks_used : 0;

  if (currentClicksUsed >= DAILY_CLICK_LIMIT) {
    if (user.daily_reset_date !== todayUzt) {
      db.prepare(`UPDATE users SET daily_clicks_used = 0, daily_reset_date = ? WHERE id = ?`).run(todayUzt, user.id);
    }
    throw new ServiceError(400, 'Daily limit of 500 clicks reached. Resets at midnight Uzbekistan time.');
  }

  db.prepare(`INSERT INTO click_requests (request_id, user_id, created_at) VALUES (?, ?, ?)`).run(
    requestId,
    user.id,
    nowMs
  );

  // Periodically prune old click request IDs (> 1 hour)
  if (currentClicksUsed % 25 === 0) {
    db.prepare(`DELETE FROM click_requests WHERE created_at < ?`).run(nowMs - 3600_000);
  }

  const earned = getPerClickForLevel(user.boost_level);
  const nextDailyUsed = currentClicksUsed + 1;

  db.prepare(`
    UPDATE users
    SET balance = balance + ?,
        total_clicks = total_clicks + 1,
        daily_clicks_used = ?,
        daily_reset_date = ?,
        last_click_ms = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(earned, nextDailyUsed, todayUzt, nowMs, user.id);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(user.id) as UserRow;
  return {
    earned,
    profile: mapUserToProfile(updated),
  };
});

export const purchaseBoost = db.transaction((userId: number, targetLevel: number) => {
  if (!Number.isInteger(targetLevel) || targetLevel < 2 || targetLevel > 5) {
    throw new ServiceError(400, 'Invalid boost level requested.');
  }

  const user = assertPlayableAccount(
    db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow | undefined
  );

  if (targetLevel !== user.boost_level + 1) {
    throw new ServiceError(400, 'Boost upgrades must be purchased sequentially in order.');
  }

  const tier = BOOST_LEVELS.find((b) => b.level === targetLevel);
  if (!tier) {
    throw new ServiceError(400, 'Boost tier not found.');
  }

  if (user.balance < tier.price) {
    throw new ServiceError(400, `Insufficient VYRO balance. Need ${tier.price.toLocaleString()} VYRO.`);
  }

  const updateRes = db.prepare(`
    UPDATE users
    SET balance = balance - ?,
        boost_level = ?,
        updated_at = datetime('now')
    WHERE id = ? AND boost_level = ? AND balance >= ?
  `).run(tier.price, targetLevel, user.id, user.boost_level, tier.price);

  if (updateRes.changes !== 1) {
    throw new ServiceError(409, 'Boost purchase could not be validated. Please refresh and try again.');
  }

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(user.id) as UserRow;
  return {
    purchasedTier: tier,
    profile: mapUserToProfile(updated),
  };
});

export const claimDailyReward = db.transaction((userId: number) => {
  const user = assertPlayableAccount(
    db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow | undefined
  );

  const todayUzt = getUzbekistanDateKey();
  if (user.last_daily_claim_date === todayUzt) {
    throw new ServiceError(409, 'Daily reward already claimed for today.');
  }

  const dailyInfo = computeNextDailyRewardInfo(user, todayUzt);
  const claimedDay = dailyInfo.nextDay;
  const rewardAmount = dailyInfo.nextAmount;

  db.prepare(`
    UPDATE users
    SET balance = balance + ?,
        daily_streak = ?,
        last_daily_claim_date = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(rewardAmount, claimedDay, todayUzt, user.id);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(user.id) as UserRow;
  return {
    claimedDay,
    rewardAmount,
    profile: mapUserToProfile(updated),
  };
});

export function listTasksForUser(userId: number): TaskItem[] {
  const rows = db
    .prepare(`
      SELECT
        t.id, t.title, t.channel_name, t.channel_url, t.channel_username,
        t.reward, t.is_active,
        tc.completed_at
      FROM tasks t
      LEFT JOIN task_completions tc ON tc.task_id = t.id AND tc.user_id = ?
      WHERE t.is_active = 1
      ORDER BY t.id ASC
    `)
    .all(userId) as Array<{
      id: number;
      title: string;
      channel_name: string;
      channel_url: string;
      channel_username: string;
      reward: number;
      is_active: number;
      completed_at: string | null;
    }>;

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    channelName: r.channel_name,
    channelUrl: r.channel_url,
    channelUsername: r.channel_username,
    reward: r.reward,
    isActive: Boolean(r.is_active),
    completed: Boolean(r.completed_at),
    completedAt: r.completed_at,
  }));
}

export function getTaskForVerification(userId: number, taskId: number) {
  const user = assertPlayableAccount(
    db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow | undefined
  );
  const task = db
    .prepare(`SELECT * FROM tasks WHERE id = ? AND is_active = 1`)
    .get(taskId) as {
      id: number;
      title: string;
      channel_name: string;
      channel_url: string;
      channel_username: string;
      reward: number;
    } | undefined;

  if (!task) {
    throw new ServiceError(404, 'Task not found or inactive.');
  }

  const existing = db
    .prepare(`SELECT id FROM task_completions WHERE user_id = ? AND task_id = ?`)
    .get(userId, taskId);

  if (existing) {
    throw new ServiceError(409, 'Task reward has already been claimed on this account.');
  }

  return { user, task };
}

export const completeTaskRewardTransaction = db.transaction((userId: number, taskId: number) => {
  const user = assertPlayableAccount(
    db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow | undefined
  );
  const task = db
    .prepare(`SELECT * FROM tasks WHERE id = ? AND is_active = 1`)
    .get(taskId) as { id: number; reward: number } | undefined;

  if (!task) {
    throw new ServiceError(404, 'Task not found or inactive.');
  }

  const existing = db
    .prepare(`SELECT id FROM task_completions WHERE user_id = ? AND task_id = ?`)
    .get(user.id, task.id);
  if (existing) {
    throw new ServiceError(409, 'Task reward already claimed.');
  }

  db.prepare(`
    INSERT INTO task_completions (user_id, task_id, reward)
    VALUES (?, ?, ?)
  `).run(user.id, task.id, task.reward);

  db.prepare(`
    UPDATE users
    SET balance = balance + ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(task.reward, user.id);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(user.id) as UserRow;
  return {
    reward: task.reward,
    profile: mapUserToProfile(updated),
  };
});

export function getReferralStats(userId: number) {
  const user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow | undefined;
  if (!user) throw new ServiceError(404, 'User not found.');

  const rows = db
    .prepare(`
      SELECT
        r.id,
        u.first_name,
        u.last_name,
        u.username,
        u.photo_url,
        r.reward,
        r.created_at
      FROM referrals r
      JOIN users u ON u.id = r.referred_user_id
      WHERE r.referrer_user_id = ?
      ORDER BY r.id DESC
      LIMIT 100
    `)
    .all(userId) as Array<{
      id: number;
      first_name: string;
      last_name: string;
      username: string;
      photo_url: string;
      reward: number;
      created_at: string;
    }>;

  const totals = db
    .prepare(`
      SELECT COUNT(*) AS count, COALESCE(SUM(reward), 0) AS totalEarned
      FROM referrals
      WHERE referrer_user_id = ?
    `)
    .get(userId) as { count: number; totalEarned: number };

  const entries: ReferralEntry[] = rows.map((r) => ({
    id: r.id,
    firstName: r.first_name,
    lastName: r.last_name,
    username: r.username,
    photoUrl: r.photo_url,
    reward: r.reward,
    createdAt: r.created_at,
  }));

  return {
    referralCode: user.referral_code,
    referralLink: buildReferralLink(user.referral_code),
    totalInvited: totals.count,
    totalEarned: totals.totalEarned,
    rewardPerInvite: REFERRAL_REWARD,
    referrals: entries,
  };
}

export function listEventsForUser(userId: number): EventItem[] {
  const rows = db
    .prepare(`
      SELECT
        e.*,
        (SELECT COUNT(*) FROM event_participants ep WHERE ep.event_id = e.id) AS participant_count,
        EXISTS(SELECT 1 FROM event_participants ep2 WHERE ep2.event_id = e.id AND ep2.user_id = ?) AS joined
      FROM events e
      ORDER BY e.allow_participation DESC, e.id ASC
    `)
    .all(userId) as Array<{
      id: number;
      title: string;
      description: string;
      type: 'free_community' | 'real_prize_disabled';
      status_label: string;
      starts_at: string;
      ends_at: string;
      allow_participation: number;
      disabled_reason: string | null;
      participant_count: number;
      joined: number;
    }>;

  return rows.map((e) => ({
    id: e.id,
    title: e.title,
    description: e.description,
    type: e.type,
    statusLabel: e.status_label,
    startsAt: e.starts_at,
    endsAt: e.ends_at,
    participantCount: e.participant_count,
    joined: Boolean(e.joined),
    allowParticipation: Boolean(e.allow_participation),
    disabledReason: e.disabled_reason,
  }));
}

export const joinFreeEvent = db.transaction((userId: number, eventId: number) => {
  const user = assertPlayableAccount(
    db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow | undefined
  );

  const event = db.prepare(`SELECT * FROM events WHERE id = ?`).get(eventId) as
    | { id: number; type: string; allow_participation: number; disabled_reason: string | null }
    | undefined;

  if (!event) {
    throw new ServiceError(404, 'Event not found.');
  }

  if (event.type !== 'free_community' || !event.allow_participation) {
    throw new ServiceError(
      403,
      event.disabled_reason || 'Participation in this event is disabled pending verification.'
    );
  }

  // Strictly free participation: zero VYRO deductions, zero fees
  db.prepare(`
    INSERT OR IGNORE INTO event_participants (event_id, user_id)
    VALUES (?, ?)
  `).run(event.id, user.id);

  return listEventsForUser(user.id);
});

export interface SettledWinner {
  telegramId: string;
  rank: number;
  reward: number;
  notifyLeaderboard: boolean;
  telegramWriteAccess: boolean;
}

export const settleLeaderboardCycleIfDue = db.transaction((forceSettle = false): {
  settledCycleId: number;
  winnersCount: number;
  totalPaid: number;
  winners: SettledWinner[];
} | null => {
  const activeCycle = db
    .prepare(`SELECT * FROM leaderboard_cycles WHERE settled_at IS NULL ORDER BY id DESC LIMIT 1`)
    .get() as
    | { id: number; started_at: string; next_settlement_at: string; settled_at: string | null }
    | undefined;

  const now = new Date();
  if (!activeCycle) {
    const next = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    db.prepare(`INSERT INTO leaderboard_cycles (started_at, next_settlement_at) VALUES (?, ?)`).run(
      now.toISOString(),
      next.toISOString()
    );
    return null;
  }

  const dueMs = new Date(activeCycle.next_settlement_at).getTime();
  if (!forceSettle && now.getTime() < dueMs) {
    return null;
  }

  const topPlayers = db
    .prepare(`
      SELECT id, telegram_id, balance, notify_leaderboard, telegram_write_access
      FROM users
      WHERE is_banned = 0
      ORDER BY balance DESC, total_clicks DESC, id ASC
      LIMIT 100
    `)
    .all() as Array<{
      id: number;
      telegram_id: string;
      balance: number;
      notify_leaderboard: number;
      telegram_write_access: number;
    }>;

  let totalPaid = 0;
  const winners: SettledWinner[] = [];

  topPlayers.forEach((player, index) => {
    const rank = index + 1;
    const reward = getLeaderboardRewardForRank(rank);
    if (reward <= 0) return;

    const insertRes = db
      .prepare(`
        INSERT OR IGNORE INTO leaderboard_payouts (cycle_id, user_id, rank, balance_snapshot, reward)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(activeCycle.id, player.id, rank, player.balance, reward);

    if (insertRes.changes === 1) {
      db.prepare(`UPDATE users SET balance = balance + ?, updated_at = datetime('now') WHERE id = ?`).run(
        reward,
        player.id
      );
      totalPaid += reward;
      winners.push({
        telegramId: player.telegram_id,
        rank,
        reward,
        notifyLeaderboard: Boolean(player.notify_leaderboard),
        telegramWriteAccess: Boolean(player.telegram_write_access),
      });
    }
  });

  db.prepare(`
    UPDATE leaderboard_cycles
    SET settled_at = ?, total_paid = ?, winners_count = ?
    WHERE id = ? AND settled_at IS NULL
  `).run(now.toISOString(), totalPaid, winners.length, activeCycle.id);

  const next = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  db.prepare(`INSERT INTO leaderboard_cycles (started_at, next_settlement_at) VALUES (?, ?)`).run(
    now.toISOString(),
    next.toISOString()
  );

  return {
    settledCycleId: activeCycle.id,
    winnersCount: winners.length,
    totalPaid,
    winners,
  };
});

export async function notifyLeaderboardWinners(winners: SettledWinner[]): Promise<void> {
  for (const w of winners) {
    if (w.notifyLeaderboard && w.telegramWriteAccess) {
      await sendTelegramBotMessage(
        w.telegramId,
        `VYRO Leaderboard Result: You finished Rank #${w.rank} and earned +${w.reward.toLocaleString()} VYRO.`
      );
    }
  }
}

export function getLeaderboardData(requestingUserId: number) {
  const settled = settleLeaderboardCycleIfDue(false);
  if (settled && settled.winners.length > 0) {
    void notifyLeaderboardWinners(settled.winners);
  }

  const activeCycle = db
    .prepare(`SELECT * FROM leaderboard_cycles WHERE settled_at IS NULL ORDER BY id DESC LIMIT 1`)
    .get() as { id: number; started_at: string; next_settlement_at: string };

  const lastSettled = db
    .prepare(`SELECT * FROM leaderboard_cycles WHERE settled_at IS NOT NULL ORDER BY id DESC LIMIT 1`)
    .get() as { id: number; settled_at: string; total_paid: number; winners_count: number } | undefined;

  const rows = db
    .prepare(`
      SELECT id, telegram_id, first_name, last_name, username, photo_url, balance
      FROM users
      WHERE is_banned = 0
      ORDER BY balance DESC, total_clicks DESC, id ASC
      LIMIT 100
    `)
    .all() as Array<{
      id: number;
      telegram_id: string;
      first_name: string;
      last_name: string;
      username: string;
      photo_url: string;
      balance: number;
    }>;

  const entries: LeaderboardEntry[] = rows.map((r, idx) => {
    const rank = idx + 1;
    return {
      rank,
      telegramId: r.telegram_id,
      firstName: r.first_name,
      lastName: r.last_name,
      username: r.username,
      photoUrl: r.photo_url,
      balance: r.balance,
      dailyReward: getLeaderboardRewardForRank(rank),
    };
  });

  const userRow = db.prepare(`SELECT balance, is_banned FROM users WHERE id = ?`).get(requestingUserId) as
    | { balance: number; is_banned: number }
    | undefined;

  let myRank: number | null = null;
  if (userRow && !userRow.is_banned) {
    const rankRow = db
      .prepare(`SELECT COUNT(*) + 1 AS r FROM users WHERE is_banned = 0 AND balance > ?`)
      .get(userRow.balance) as { r: number };
    myRank = rankRow.r;
  }

  return {
    cycleId: activeCycle.id,
    startedAt: activeCycle.started_at,
    nextSettlementAt: activeCycle.next_settlement_at,
    lastSettledAt: lastSettled?.settled_at ?? null,
    myRank,
    entries,
  };
}

export function updateNotificationPreferences(
  userId: number,
  prefs: {
    dailyReward?: boolean;
    newTasks?: boolean;
    boostAvailable?: boolean;
    leaderboardResults?: boolean;
    telegramWriteAccess?: boolean;
  }
): PlayerProfile {
  const existing = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow | undefined;
  if (!existing) throw new ServiceError(404, 'Player not found.');

  const dailyReward = typeof prefs.dailyReward === 'boolean' ? (prefs.dailyReward ? 1 : 0) : existing.notify_daily_reward;
  const newTasks = typeof prefs.newTasks === 'boolean' ? (prefs.newTasks ? 1 : 0) : existing.notify_new_tasks;
  const boostAvailable =
    typeof prefs.boostAvailable === 'boolean' ? (prefs.boostAvailable ? 1 : 0) : existing.notify_boost_available;
  const leaderboard =
    typeof prefs.leaderboardResults === 'boolean'
      ? prefs.leaderboardResults
        ? 1
        : 0
      : existing.notify_leaderboard;
  const writeAccess =
    typeof prefs.telegramWriteAccess === 'boolean'
      ? prefs.telegramWriteAccess
        ? 1
        : 0
      : existing.telegram_write_access;

  db.prepare(`
    UPDATE users
    SET notify_daily_reward = ?,
        notify_new_tasks = ?,
        notify_boost_available = ?,
        notify_leaderboard = ?,
        telegram_write_access = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(dailyReward, newTasks, boostAvailable, leaderboard, writeAccess, userId);

  const updated = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as UserRow;
  return mapUserToProfile(updated);
}

// --- OWNER ADMIN FUNCTIONS ---

export function getAdminOverview() {
  const todayUzt = getUzbekistanDateKey();
  const stats = db
    .prepare(`
      SELECT
        COUNT(*) AS totalPlayers,
        COALESCE(SUM(CASE WHEN is_banned = 1 THEN 1 ELSE 0 END), 0) AS bannedPlayers,
        COALESCE(SUM(CASE WHEN daily_reset_date = ? AND daily_clicks_used > 0 THEN 1 ELSE 0 END), 0) AS activeToday,
        COALESCE(SUM(total_clicks), 0) AS totalClicks,
        COALESCE(SUM(balance), 0) AS totalBalance
      FROM users
    `)
    .get(todayUzt) as {
      totalPlayers: number;
      bannedPlayers: number;
      activeToday: number;
      totalClicks: number;
      totalBalance: number;
    };

  const taskCompletions = (db.prepare(`SELECT COUNT(*) AS cnt FROM task_completions`).get() as { cnt: number }).cnt;
  const totalReferrals = (db.prepare(`SELECT COUNT(*) AS cnt FROM referrals`).get() as { cnt: number }).cnt;
  const maintenanceMode = isMaintenanceModeEnabled();

  const tasks = db.prepare(`SELECT * FROM tasks ORDER BY id DESC`).all() as Array<{
    id: number;
    title: string;
    channel_name: string;
    channel_url: string;
    channel_username: string;
    reward: number;
    is_active: number;
  }>;

  const cycles = db
    .prepare(`SELECT * FROM leaderboard_cycles ORDER BY id DESC LIMIT 10`)
    .all() as Array<{
      id: number;
      started_at: string;
      next_settlement_at: string;
      settled_at: string | null;
      total_paid: number;
      winners_count: number;
    }>;

  return {
    stats: {
      ...stats,
      taskCompletions,
      totalReferrals,
      maintenanceMode,
    },
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      channelName: t.channel_name,
      channelUrl: t.channel_url,
      channelUsername: t.channel_username,
      reward: t.reward,
      isActive: Boolean(t.is_active),
    })),
    cycles,
  };
}

export function getAdminPlayers(searchQuery: string) {
  const q = searchQuery.trim();
  const like = `%${q}%`;
  const rows = q
    ? (db
        .prepare(`
          SELECT id, telegram_id, first_name, last_name, username, photo_url, balance, boost_level, total_clicks, is_banned, created_at
          FROM users
          WHERE telegram_id LIKE ? OR username LIKE ? OR first_name LIKE ? OR last_name LIKE ?
          ORDER BY balance DESC
          LIMIT 100
        `)
        .all(like, like, like, like) as UserRow[])
    : (db
        .prepare(`
          SELECT id, telegram_id, first_name, last_name, username, photo_url, balance, boost_level, total_clicks, is_banned, created_at
          FROM users
          ORDER BY balance DESC
          LIMIT 100
        `)
        .all() as UserRow[]);

  return rows.map((r) => ({
    id: r.id,
    telegramId: r.telegram_id,
    firstName: r.first_name,
    lastName: r.last_name,
    username: r.username,
    photoUrl: r.photo_url,
    balance: r.balance,
    boostLevel: r.boost_level,
    totalClicks: r.total_clicks,
    isBanned: Boolean(r.is_banned),
    isOwner: isOwnerTelegramId(r.telegram_id),
  }));
}

export function setPlayerBanStatus(targetPlayerId: number, banned: boolean, actingOwnerId: number) {
  if (targetPlayerId === actingOwnerId) {
    throw new ServiceError(400, 'Owner account cannot ban itself.');
  }
  const target = db.prepare(`SELECT telegram_id FROM users WHERE id = ?`).get(targetPlayerId) as
    | { telegram_id: string }
    | undefined;
  if (!target) {
    throw new ServiceError(404, 'Player not found.');
  }
  if (isOwnerTelegramId(target.telegram_id)) {
    throw new ServiceError(400, 'Cannot ban the owner account.');
  }
  db.prepare(`UPDATE users SET is_banned = ?, updated_at = datetime('now') WHERE id = ?`).run(
    banned ? 1 : 0,
    targetPlayerId
  );
}

export function setMaintenanceMode(enabled: boolean): boolean {
  db.prepare(`
    INSERT INTO app_settings (key, value) VALUES ('maintenance_mode', ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(enabled ? '1' : '0');
  return enabled;
}

export async function createAdminTask(input: {
  title: string;
  channelName: string;
  channelUrl: string;
  channelUsername: string;
  reward: number;
}) {
  const title = input.title.trim().slice(0, 120);
  const channelName = input.channelName.trim().slice(0, 80);
  const channelUrl = input.channelUrl.trim().slice(0, 256);
  const channelUsername = input.channelUsername.trim().slice(0, 80);
  const reward = Math.floor(Number(input.reward));

  if (!title || !channelName || !channelUrl.startsWith('https://t.me/') || !channelUsername || !Number.isFinite(reward) || reward < 0) {
    throw new ServiceError(400, 'Invalid task parameters. Channel URL must start with https://t.me/.');
  }

  const normalizedUsername = channelUsername.startsWith('@') ? channelUsername : `@${channelUsername}`;
  const res = db
    .prepare(`
      INSERT INTO tasks (title, channel_name, channel_url, channel_username, reward, is_active)
      VALUES (?, ?, ?, ?, ?, 1)
    `)
    .run(title, channelName, channelUrl, normalizedUsername, reward);

  // Notify opted-in users with write access if bot token is set
  const subscribers = db
    .prepare(`
      SELECT telegram_id FROM users
      WHERE is_banned = 0 AND notify_new_tasks = 1 AND telegram_write_access = 1
      LIMIT 200
    `)
    .all() as Array<{ telegram_id: string }>;

  for (const sub of subscribers) {
    void sendTelegramBotMessage(
      sub.telegram_id,
      `New VYRO Task: ${title} (+${reward.toLocaleString()} VYRO). Open VYRO to complete it.`
    );
  }

  return Number(res.lastInsertRowid);
}

export function updateAdminTask(
  taskId: number,
  input: { title?: string; channelName?: string; channelUrl?: string; channelUsername?: string; reward?: number; isActive?: boolean }
) {
  const existing = db.prepare(`SELECT * FROM tasks WHERE id = ?`).get(taskId) as
    | {
        id: number;
        title: string;
        channel_name: string;
        channel_url: string;
        channel_username: string;
        reward: number;
        is_active: number;
      }
    | undefined;
  if (!existing) throw new ServiceError(404, 'Task not found.');

  const title = input.title !== undefined ? input.title.trim().slice(0, 120) : existing.title;
  const channelName = input.channelName !== undefined ? input.channelName.trim().slice(0, 80) : existing.channel_name;
  const channelUrl = input.channelUrl !== undefined ? input.channelUrl.trim().slice(0, 256) : existing.channel_url;
  const rawUser = input.channelUsername !== undefined ? input.channelUsername.trim().slice(0, 80) : existing.channel_username;
  const channelUsername = rawUser.startsWith('@') ? rawUser : `@${rawUser}`;
  const reward = input.reward !== undefined ? Math.floor(Number(input.reward)) : existing.reward;
  const isActive = input.isActive !== undefined ? (input.isActive ? 1 : 0) : existing.is_active;

  if (!title || !channelName || !channelUrl.startsWith('https://t.me/') || !Number.isFinite(reward) || reward < 0) {
    throw new ServiceError(400, 'Invalid task update values.');
  }

  db.prepare(`
    UPDATE tasks
    SET title = ?, channel_name = ?, channel_url = ?, channel_username = ?, reward = ?, is_active = ?
    WHERE id = ?
  `).run(title, channelName, channelUrl, channelUsername, reward, isActive, taskId);
}

export function deleteAdminTask(taskId: number) {
  const res = db.prepare(`DELETE FROM tasks WHERE id = ?`).run(taskId);
  if (res.changes === 0) throw new ServiceError(404, 'Task not found.');
}
