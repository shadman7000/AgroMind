CREATE TABLE IF NOT EXISTS decision_audit (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS decision_audit_user_created_idx
  ON decision_audit (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS decision_outcomes (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  action_id TEXT NOT NULL,
  action_title TEXT NOT NULL,
  rating TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS decision_outcomes_user_created_idx
  ON decision_outcomes (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS chat_messages_user_created_idx
  ON chat_messages (user_id, created_at DESC);
