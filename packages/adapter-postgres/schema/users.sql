CREATE TABLE IF NOT EXISTS users (
  id text PRIMARY KEY,
  user_name text NOT NULL,
  email_address text NOT NULL UNIQUE
);
