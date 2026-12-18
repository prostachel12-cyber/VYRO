import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDatabase } from './server/db.ts';
import {
  getOwnerTelegramId,
  getTelegramBotToken,
  getTelegramBotUsername,
  issueSessionToken,
  requireAuth,
  requireOwner,
  verifyTelegramChannelMembership,
  verifyTelegramInitData,
  type AuthenticatedRequest,
} from './server/telegramAuth.ts';
import { createRateLimiter } from './server/rateLimit.ts';
import {
  ServiceError,
  authenticateTelegramPlayer,
  claimDailyReward,
  completeTaskRewardTransaction,
  createAdminTask,
  deleteAdminTask,
  getAdminOverview,
  getAdminPlayers,
  getLeaderboardData,
  getPlayerProfileById,
  getReferralStats,
  getTaskForVerification,
  isMaintenanceModeEnabled,
  joinFreeEvent,
  listEventsForUser,
  listTasksForUser,
  notifyLeaderboardWinners,
  performMineClick,
  purchaseBoost,
  setMaintenanceMode,
  setPlayerBanStatus,
  settleLeaderboardCycleIfDue,
  updateAdminTask,
  updateNotificationPreferences,
} from './server/gameService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

initDatabase();

// Periodically check 24-hour leaderboard payout cycle (every 5 minutes)
setInterval(() => {
  try {
    const settled = settleLeaderboardCycleIfDue(false);
    if (settled && settled.winners.length > 0) {
      void notifyLeaderboardWinners(settled.winners);
    }
  } catch {
    // Keep scheduler resilient
  }
}, 5 * 60 * 1000).unref();

const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));

// Global API rate limiter per IP
const generalApiLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 240,
  keyBy: 'ip',
  message: 'Too many requests from this network. Please wait a moment.',
});

// Strict per-user click rate limiters to block automated farming scripts
const clickBurstLimiter = createRateLimiter({
  windowMs: 1_000,
  maxRequests: 12,
  keyBy: 'user',
  message: 'Clicking too quickly. Please tap naturally.',
});

const clickWindowLimiter = createRateLimiter({
  windowMs: 15_000,
  maxRequests: 120,
  keyBy: 'user',
  message: 'Automated click rate detected. Please pause briefly.',
});

const taskVerifyLimiter = createRateLimiter({
  windowMs: 30_000,
  maxRequests: 6,
  keyBy: 'user',
  message: 'Please wait a few seconds before re-checking channel membership.',
});

app.use('/api', generalApiLimiter);

// Public config readiness status (never exposes secrets)
app.get('/api/status', (_req, res) => {
  const botUsername = getTelegramBotUsername();
  res.json({
    telegramBotConfigured: Boolean(getTelegramBotToken()),
    telegramBotUsernameConfigured: Boolean(botUsername),
    ownerConfigured: Boolean(getOwnerTelegramId()),
    maintenanceMode: isMaintenanceModeEnabled(),
    botUsername: botUsername || null,
  });
});

// Cryptographic Telegram initData authentication
app.post('/api/auth/telegram', (req, res) => {
  const rawInitData = typeof req.body?.initData === 'string' ? req.body.initData : '';
  const verification = verifyTelegramInitData(rawInitData);
  if (!verification.ok) {
    res.status(verification.status).json({ error: verification.error });
    return;
  }

  try {
    const profile = authenticateTelegramPlayer(verification.user);
    const token = issueSessionToken(profile.id, profile.telegramId);
    res.json({
      token,
      profile,
      maintenanceMode: isMaintenanceModeEnabled(),
    });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Authentication failed due to a server error.' });
  }
});

// Refresh authenticated player profile
app.get('/api/me', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const profile = getPlayerProfileById(req.auth!.userId);
    res.json({
      profile,
      maintenanceMode: isMaintenanceModeEnabled(),
    });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to load profile.' });
  }
});

// Mine click endpoint (transactional + rate-limited + idempotent requestId)
app.post('/api/mine/click', requireAuth, clickBurstLimiter, clickWindowLimiter, (req: AuthenticatedRequest, res) => {
  const requestId = typeof req.body?.requestId === 'string' ? req.body.requestId : '';
  try {
    const result = performMineClick(req.auth!.userId, requestId);
    res.json(result);
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to process mine click.' });
  }
});

// Sequential boost purchase
app.post('/api/boost/upgrade', requireAuth, (req: AuthenticatedRequest, res) => {
  const targetLevel = Number(req.body?.targetLevel);
  try {
    const result = purchaseBoost(req.auth!.userId, targetLevel);
    res.json(result);
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to upgrade boost.' });
  }
});

// 7-day Daily Reward claim
app.post('/api/daily/claim', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const result = claimDailyReward(req.auth!.userId);
    res.json(result);
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to claim daily reward.' });
  }
});

// Tasks list
app.get('/api/tasks', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const tasks = listTasksForUser(req.auth!.userId);
    res.json({ tasks });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to load tasks.' });
  }
});

// Real Telegram Bot API membership verification & single-claim transaction
app.post('/api/tasks/:id/verify', requireAuth, taskVerifyLimiter, async (req: AuthenticatedRequest, res) => {
  const taskId = Number(req.params.id);
  if (!Number.isInteger(taskId) || taskId <= 0) {
    res.status(400).json({ error: 'Invalid task ID.' });
    return;
  }

  try {
    const { user, task } = getTaskForVerification(req.auth!.userId, taskId);
    const membership = await verifyTelegramChannelMembership(task.channel_username, user.telegram_id);

    if (!membership.ok) {
      res.status(membership.status).json({ error: membership.error });
      return;
    }

    if (!membership.isMember) {
      res.status(400).json({
        error: `Membership not found in ${task.channel_name} (${task.channel_username}). Please join the channel first, then tap CHECK.`,
      });
      return;
    }

    const rewardResult = completeTaskRewardTransaction(req.auth!.userId, taskId);
    const tasks = listTasksForUser(req.auth!.userId);
    res.json({
      verified: true,
      reward: rewardResult.reward,
      profile: rewardResult.profile,
      tasks,
    });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to verify task membership.' });
  }
});

// Referral stats & unique deep link
app.get('/api/referral', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const data = getReferralStats(req.auth!.userId);
    res.json(data);
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to load referral statistics.' });
  }
});

// Free Events list & join (zero fees/deductions)
app.get('/api/events', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const events = listEventsForUser(req.auth!.userId);
    res.json({ events });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to load events.' });
  }
});

app.post('/api/events/:id/join', requireAuth, (req: AuthenticatedRequest, res) => {
  const eventId = Number(req.params.id);
  if (!Number.isInteger(eventId) || eventId <= 0) {
    res.status(400).json({ error: 'Invalid event ID.' });
    return;
  }
  try {
    const events = joinFreeEvent(req.auth!.userId, eventId);
    res.json({ events });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to join event.' });
  }
});

// TOP 100 Leaderboard (24h cycle settlement)
app.get('/api/leaderboard', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const data = getLeaderboardData(req.auth!.userId);
    res.json(data);
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to load leaderboard.' });
  }
});

// Optional notification preferences
app.post('/api/notifications/preferences', requireAuth, (req: AuthenticatedRequest, res) => {
  try {
    const profile = updateNotificationPreferences(req.auth!.userId, {
      dailyReward: typeof req.body?.dailyReward === 'boolean' ? req.body.dailyReward : undefined,
      newTasks: typeof req.body?.newTasks === 'boolean' ? req.body.newTasks : undefined,
      boostAvailable: typeof req.body?.boostAvailable === 'boolean' ? req.body.boostAvailable : undefined,
      leaderboardResults: typeof req.body?.leaderboardResults === 'boolean' ? req.body.leaderboardResults : undefined,
      telegramWriteAccess: typeof req.body?.telegramWriteAccess === 'boolean' ? req.body.telegramWriteAccess : undefined,
    });
    res.json({ profile });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to update notification preferences.' });
  }
});

// --- OWNER-ONLY ADMIN ENDPOINTS ---

app.get('/api/admin/overview', requireAuth, requireOwner, (_req, res) => {
  try {
    res.json(getAdminOverview());
  } catch {
    res.status(500).json({ error: 'Failed to load admin overview.' });
  }
});

app.get('/api/admin/players', requireAuth, requireOwner, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q : '';
  try {
    res.json({ players: getAdminPlayers(q) });
  } catch {
    res.status(500).json({ error: 'Failed to load players.' });
  }
});

app.post('/api/admin/players/:id/ban', requireAuth, requireOwner, (req: AuthenticatedRequest, res) => {
  const targetId = Number(req.params.id);
  const banned = Boolean(req.body?.banned);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    res.status(400).json({ error: 'Invalid player ID.' });
    return;
  }
  try {
    setPlayerBanStatus(targetId, banned, req.auth!.userId);
    res.json({ ok: true });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to update player status.' });
  }
});

app.post('/api/admin/maintenance', requireAuth, requireOwner, (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  const current = setMaintenanceMode(enabled);
  res.json({ maintenanceMode: current });
});

app.post('/api/admin/tasks', requireAuth, requireOwner, async (req, res) => {
  try {
    const taskId = await createAdminTask({
      title: String(req.body?.title ?? ''),
      channelName: String(req.body?.channelName ?? ''),
      channelUrl: String(req.body?.channelUrl ?? ''),
      channelUsername: String(req.body?.channelUsername ?? ''),
      reward: Number(req.body?.reward ?? 0),
    });
    res.json({ id: taskId, ...getAdminOverview() });
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to create task.' });
  }
});

app.patch('/api/admin/tasks/:id', requireAuth, requireOwner, (req, res) => {
  const taskId = Number(req.params.id);
  if (!Number.isInteger(taskId) || taskId <= 0) {
    res.status(400).json({ error: 'Invalid task ID.' });
    return;
  }
  try {
    updateAdminTask(taskId, {
      title: typeof req.body?.title === 'string' ? req.body.title : undefined,
      channelName: typeof req.body?.channelName === 'string' ? req.body.channelName : undefined,
      channelUrl: typeof req.body?.channelUrl === 'string' ? req.body.channelUrl : undefined,
      channelUsername: typeof req.body?.channelUsername === 'string' ? req.body.channelUsername : undefined,
      reward: req.body?.reward !== undefined ? Number(req.body.reward) : undefined,
      isActive: typeof req.body?.isActive === 'boolean' ? req.body.isActive : undefined,
    });
    res.json(getAdminOverview());
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to update task.' });
  }
});

app.delete('/api/admin/tasks/:id', requireAuth, requireOwner, (req, res) => {
  const taskId = Number(req.params.id);
  if (!Number.isInteger(taskId) || taskId <= 0) {
    res.status(400).json({ error: 'Invalid task ID.' });
    return;
  }
  try {
    deleteAdminTask(taskId);
    res.json(getAdminOverview());
  } catch (err) {
    if (err instanceof ServiceError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    res.status(500).json({ error: 'Failed to delete task.' });
  }
});

app.post('/api/admin/leaderboard/settle', requireAuth, requireOwner, async (_req, res) => {
  try {
    const settled = settleLeaderboardCycleIfDue(true);
    if (settled && settled.winners.length > 0) {
      await notifyLeaderboardWinners(settled.winners);
    }
    res.json({ settled, ...getAdminOverview() });
  } catch {
    res.status(500).json({ error: 'Failed to settle leaderboard cycle.' });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Serve Vite in dev or built dist in production
async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VYRO server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VYRO server:', err);
  process.exit(1);
});
