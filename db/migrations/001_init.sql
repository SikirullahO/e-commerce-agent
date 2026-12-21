-- ShopAgent schema. Money is integer kobo (NGN minor units) in bigint; times are UTC.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name          text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  password_hash text NOT NULL,
  -- A user with a shop name is also a seller.
  shop_name     text CHECK (shop_name IS NULL OR char_length(shop_name) BETWEEN 2 AND 60),
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);

CREATE TABLE products (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id   uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slug        text NOT NULL UNIQUE,
  title       text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 120),
  description text NOT NULL CHECK (char_length(description) <= 2000),
  category    text NOT NULL,
  price       bigint NOT NULL CHECK (price > 0 AND price <= 100000000000),
  stock       integer NOT NULL CHECK (stock >= 0),
  image_url   text CHECK (image_url IS NULL OR image_url LIKE 'https://%'),
  active      boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  search      tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('english', title), 'A') ||
    setweight(to_tsvector('english', category), 'B') ||
    setweight(to_tsvector('english', description), 'C')
  ) STORED
);
CREATE INDEX products_search_idx ON products USING gin (search);
CREATE INDEX products_seller_idx ON products (seller_id);
CREATE INDEX products_category_idx ON products (category) WHERE active;

CREATE TABLE cart_items (
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantity   integer NOT NULL CHECK (quantity BETWEEN 1 AND 20),
  added_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_id)
);

CREATE TABLE orders (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id    uuid NOT NULL REFERENCES users(id),
  reference   text NOT NULL UNIQUE,
  -- pending_payment: stock is held until expires_at.
  -- refund_due: paid after the hold ran out and the stock was gone.
  status      text NOT NULL CHECK (status IN ('pending_payment', 'paid', 'expired', 'cancelled', 'refund_due')),
  -- Orders made by checking out the same cart again share a group, so at most
  -- one of them is ever kept as paid (a second payment is marked refund_due).
  checkout_group uuid NOT NULL,
  subtotal    bigint NOT NULL CHECK (subtotal >= 0),
  shipping    bigint NOT NULL CHECK (shipping >= 0),
  total       bigint NOT NULL CHECK (total = subtotal + shipping),
  currency    text NOT NULL DEFAULT 'NGN',
  full_name   text NOT NULL,
  phone       text NOT NULL,
  address     text NOT NULL,
  city        text NOT NULL,
  state       text NOT NULL,
  expires_at  timestamptz NOT NULL,
  paid_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX orders_buyer_idx ON orders (buyer_id, created_at DESC);
CREATE INDEX orders_pending_idx ON orders (expires_at) WHERE status = 'pending_payment';
CREATE INDEX orders_group_idx ON orders (checkout_group);

CREATE TABLE order_items (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id  uuid REFERENCES products(id) ON DELETE SET NULL,
  seller_id   uuid NOT NULL REFERENCES users(id),
  title       text NOT NULL,
  unit_price  bigint NOT NULL CHECK (unit_price > 0),
  quantity    integer NOT NULL CHECK (quantity > 0),
  -- Each seller moves their own items along.
  fulfilment  text NOT NULL DEFAULT 'processing' CHECK (fulfilment IN ('processing', 'shipped', 'delivered'))
);
CREATE INDEX order_items_order_idx ON order_items (order_id);
CREATE INDEX order_items_seller_idx ON order_items (seller_id);

-- Fixed-window counters for sign-in attempts and agent messages.
CREATE TABLE rate_limits (
  key          text NOT NULL,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL,
  PRIMARY KEY (key, window_start)
);

-- ---- Agents ---------------------------------------------------------------

-- Each conversation belongs to one user and one agent; the server keeps it,
-- so a page cannot rewrite what was said earlier.
CREATE TABLE agent_sessions (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  agent      text NOT NULL CHECK (agent IN ('shopping', 'seller')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_sessions_user_idx ON agent_sessions (user_id, updated_at DESC);

CREATE TABLE agent_messages (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  role       text NOT NULL CHECK (role IN ('user', 'assistant')),
  content    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_messages_session_idx ON agent_messages (session_id, id);

-- One row per answer: what it cost and how it ended, for budgets and review.
CREATE TABLE agent_runs (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    uuid NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status        text NOT NULL,
  input_tokens  integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  tool_calls    integer NOT NULL DEFAULT 0,
  duration_ms   integer NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_runs_user_day_idx ON agent_runs (user_id, created_at);
CREATE INDEX agent_runs_day_idx ON agent_runs (created_at);

-- Audit trail: tool calls, refusals, approvals, suspected prompt injection.
CREATE TABLE agent_events (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    uuid REFERENCES users(id) ON DELETE SET NULL,
  session_id uuid REFERENCES agent_sessions(id) ON DELETE SET NULL,
  kind       text NOT NULL,
  tool       text,
  details    jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_events_user_idx ON agent_events (user_id, created_at DESC);

-- Human in the loop: an agent only proposes a change; its user approves it.
CREATE TABLE agent_approvals (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id  uuid NOT NULL REFERENCES agent_sessions(id) ON DELETE CASCADE,
  action      text NOT NULL,
  payload     jsonb NOT NULL,
  summary     text NOT NULL,
  status      text NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'approved', 'rejected', 'expired', 'done', 'failed')),
  result      text,
  expires_at  timestamptz NOT NULL,
  decided_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_approvals_session_idx ON agent_approvals (session_id, created_at);
