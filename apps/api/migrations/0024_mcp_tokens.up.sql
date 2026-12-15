CREATE TABLE oauth_clients (
  client_id     text PRIMARY KEY,
  client_name   text NOT NULL,
  redirect_uris text[] NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mcp_tokens (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  token_hash   bytea NOT NULL UNIQUE,
  token_prefix text NOT NULL,
  kind         text NOT NULL DEFAULT 'personal' CHECK (kind IN ('personal', 'oauth')),
  client_id    text NULL REFERENCES oauth_clients(client_id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz NULL
);

CREATE INDEX idx_mcp_tokens_user_id ON mcp_tokens (user_id);

CREATE TABLE oauth_requests (
  id                  uuid PRIMARY KEY,
  user_code           text NOT NULL UNIQUE,
  client_id           text NOT NULL REFERENCES oauth_clients(client_id) ON DELETE CASCADE,
  redirect_uri        text NOT NULL,
  code_challenge      text NOT NULL,
  state               text NULL,
  scope               text NULL,
  browser_secret_hash bytea NOT NULL,
  user_id             uuid NULL REFERENCES users(id) ON DELETE CASCADE,
  status              text NOT NULL CHECK (status IN ('pending', 'approved', 'denied', 'exchanged')),
  code_hash           bytea NULL UNIQUE,
  code_expires_at     timestamptz NULL,
  token_id            uuid NULL REFERENCES mcp_tokens(id) ON DELETE SET NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  expires_at          timestamptz NOT NULL
);

CREATE INDEX idx_oauth_requests_expires_at ON oauth_requests (expires_at);
