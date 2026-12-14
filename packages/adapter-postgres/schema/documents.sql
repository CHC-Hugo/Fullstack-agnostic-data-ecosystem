CREATE TABLE IF NOT EXISTS fae_documents (
  kind text NOT NULL, id text NOT NULL, payload jsonb NOT NULL, PRIMARY KEY (kind, id)
);
