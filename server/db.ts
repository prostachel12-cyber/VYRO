import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const dbPath = path.resolve(process.env.DB_PATH?.trim() || './data/vyro.db');
const dbDir = path.dirname(dbPath);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new Database(dbPath);

// Enable WAL mode and strict foreign keys for transactional integrity
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      telegram_id TEXT NOT NULL UNIQUE,
      first_name TEXT NOT NULL DEFAULT '',
      last_name TEXT NOT NULL DEFAULT '',
      username TEXT NOT NULL DEFAULT '',
      photo_url TEXT NOT NULL DEFAULT '',
      balance INTEGER NOT NULL DEFAULT 0 CHECK (balance >= 0),
      boost_level INTEGER NOT NULL DEFAULT 1 CHECK (boost_level BETWEEN 1 AND 5),
      total_clicks INTEGER NOT NULL DEFAULT 0 CHECK (total_clicks >= 0),
      daily_clicks_used INTEGER NOT NULL DEFAULT 0 CHECK (daily_clicks_used >= 0),
      daily_reset_date TEXT NOT NULL,
      daily_streak INTEGER NOT NULL DEFAULT 0 CHECK (daily_streak BETWEEN 0 AND 7),
      last_daily_claim_date TEXT,
      referral_code TEXT NOT NULL UNIQUE,
      referred_by_user_id INTEGER REFERENCES users(id),
      is_banned INTEGER NOT NULL DEFAULT 0,
      owner_grant_applied INTEGER NOT NULL DEFAULT 0,
      notify_daily_reward INTEGER NOT NULL DEFAULT 0,
      notify_new_tasks INTEGER NOT NULL DEFAULT 0,
      notify_boost_available INTEGER NOT NULL DEFAULT 0,
      notify_leaderboard INTEGER NOT NULL DEFAULT 0,
      telegram_write_access INTEGER NOT NULL DEFAULT 0,
      last_click_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_users_balance ON users(balance DESC);
    CREATE INDEX IF NOT EXISTS idx_users_referral_code ON users(referral_code);

    CREATE TABLE IF NOT EXISTS click_requests (
      request_id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_click_requests_created_at ON click_requests(created_at);

    CREATE TABLE IF NOT EXISTS tasks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      channel_name TEXT NOT NULL,
      channel_url TEXT NOT NULL,
      channel_username TEXT NOT NULL,
      reward INTEGER NOT NULL CHECK (reward >= 0),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS task_completions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      task_id INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      reward INTEGER NOT NULL,
      completed_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, task_id)
    );

    CREATE TABLE IF NOT EXISTS referrals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      referrer_user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      referred_user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      reward INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      CHECK (referrer_user_id != referred_user_id)
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      type TEXT NOT NULL CHECK (type IN ('free_community', 'real_prize_disabled')),
      status_label TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ends_at TEXT NOT NULL,
      allow_participation INTEGER NOT NULL DEFAULT 1,
      disabled_reason TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS event_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(event_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS leaderboard_cycles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      started_at TEXT NOT NULL,
      next_settlement_at TEXT NOT NULL,
      settled_at TEXT,
      total_paid INTEGER NOT NULL DEFAULT 0,
      winners_count INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS leaderboard_payouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      cycle_id INTEGER NOT NULL REFERENCES leaderboard_cycles(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rank INTEGER NOT NULL,
      balance_snapshot INTEGER NOT NULL,
      reward INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(cycle_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // Seed default app settings
  db.prepare(`INSERT OR IGNORE INTO app_settings (key, value) VALUES ('maintenance_mode', '0')`).run();

  // Seed the required Telegram subscription task if tasks table is empty
  const taskCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM tasks`).get() as { cnt: number }).cnt;
  if (taskCount === 0) {
    db.prepare(`
      INSERT INTO tasks (title, channel_name, channel_url, channel_username, reward, is_active)
      VALUES (?, ?, ?, ?, ?, 1)
    `).run('Subscribe to VYRO Channel', 'VYRO', 'https://t.me/larizzzff', '@larizzzff', 1000);
  }

  // Seed initial Events (strictly free participation; real-prize giveaway disabled pending verification)
  const eventCount = (db.prepare(`SELECT COUNT(*) AS cnt FROM events`).get() as { cnt: number }).cnt;
  if (eventCount === 0) {
    const now = new Date();
    const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const inFourteenDays = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);

    db.prepare(`
      INSERT INTO events (title, description, type, status_label, starts_at, ends_at, allow_participation, disabled_reason)
      VALUES (?, ?, 'free_community', 'Open · Free Entry', ?, ?, 1, NULL)
    `).run(
      'VYRO Genesis Roll Call',
      'Free community check-in event for early VYRO miners. Zero entry fees, zero bids, and zero VYRO deductions.',
      now.toISOString(),
      inSevenDays.toISOString()
    );

    db.prepare(`
      INSERT INTO events (title, description, type, status_label, starts_at, ends_at, allow_participation, disabled_reason)
      VALUES (?, ?, 'real_prize_disabled', 'Disabled · Pending Verification', ?, ?, 0, ?)
    `).run(
      'Verified Prize Distribution',
      'Real-prize giveaways remain disabled until official rules, regional eligibility, and organizer arrangements are verified.',
      inSevenDays.toISOString(),
      inFourteenDays.toISOString(),
      'Real-prize giveaways are disabled until official rules, eligibility criteria, and organizer arrangements are verified.'
    );
  }

  // Ensure an active 24h leaderboard cycle exists
  const activeCycle = db.prepare(`SELECT id FROM leaderboard_cycles WHERE settled_at IS NULL LIMIT 1`).get();
  if (!activeCycle) {
    const now = new Date();
    const next = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    db.prepare(`
      INSERT INTO leaderboard_cycles (started_at, next_settlement_at)
      VALUES (?, ?)
    `).run(now.toISOString(), next.toISOString());
  }
}
