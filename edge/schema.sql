-- Schema for the standalone portfolio. Run only on its dedicated database.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  email TEXT COLLATE NOCASE UNIQUE,
  display_name TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT 'spark',
  role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin')),
  suspended INTEGER NOT NULL DEFAULT 0,
  salt TEXT NOT NULL,
  verifier TEXT NOT NULL,
  revision INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  last_login INTEGER,
  last_seen INTEGER,
  CHECK ((role='admin' AND username='mohammad') OR (role='member' AND username!='mohammad' AND email IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL,
  seen INTEGER NOT NULL,
  revision INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_user ON sessions(user_id,revision,expires,seen);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS limits (
  bucket TEXT PRIMARY KEY NOT NULL,
  uses INTEGER NOT NULL,
  until_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS bucket_expiry ON limits(until_at);
CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  sent INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS recipients (
  message TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  member TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(message,member)
);
CREATE INDEX IF NOT EXISTS inbox ON recipients(member,message);
CREATE INDEX IF NOT EXISTS sent_time ON messages(sent);
CREATE TABLE IF NOT EXISTS admin_factors (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  encrypted TEXT NOT NULL,
  recovery TEXT NOT NULL,
  last_step INTEGER NOT NULL
);
