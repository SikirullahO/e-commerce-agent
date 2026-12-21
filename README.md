# ShopAgent: e-commerce with an AI shopping agent

A small but complete marketplace for Nigeria where an **AI agent shops for you**.
Tell it "running shoes under ₦30,000" or "a gift for my mum"; it searches the
catalogue, compares, and proposes cart changes that you approve with one click.
Sellers get a dashboard and a **business assistant** that answers "how did I do
this week?" from their real sales data and prepares price, stock and listing
changes for them to approve. Both agents remember the preferences you state.
Checkout runs through **Paystack**.

> **Live demo:** https://e-commerce-agent-ochre.vercel.app · payments run in Paystack test mode
> (card `4084 0840 8408 4081`, any future date, CVV `408`; no real money moves).
> Demo accounts are shown on the sign-in page.

## What it does

**Shoppers**
- Full-text product search with categories, product pages, cart, order history
- A shopping agent that searches, recommends and proposes cart changes through tool calls
- It remembers stated preferences (size, budget, style) across conversations; you can see and delete them
- Checkout through Paystack, with delivery charged per shop (₦1,500)

**Sellers**
- Open a shop, add and edit products, hide or relist them
- See paid orders with only their own items, mark them shipped and delivered
- Revenue, payout after the 5% commission, best sellers and low-stock alerts
- A business assistant over sales, inventory and orders that proposes price, stock and listing changes

## How it is built

```
src/
  app/            pages, server actions and API routes (Next.js App Router)
  components/     UI pieces (agent chat, product card, forms)
  services/       business logic: checkout, Paystack, the agents
    agent/        tool-calling loop, guardrails, approvals, memory, shopping and seller tools
  repositories/   all SQL, parameterised, one file per area
  lib/            config, database pool, sessions, money, rate limits
db/migrations/    the schema as ordered SQL files
scripts/          migration runner and demo seed
tests/            unit tests and database tests
```

Pages and API routes call **services**, services call **repositories**, and only
repositories hold SQL. The same layering scales to separate services later.

### Decisions worth a look

- **Payments are verified, never trusted.** The return page and the webhook both
  ask Paystack's API whether a payment succeeded, and check the amount and
  currency against the order. Webhooks are checked with Paystack's HMAC-SHA512 signature.
- **No overselling.** Checkout locks the products' rows, holds the stock for
  30 minutes, and gives it back if the order is not paid. A payment that arrives
  late takes the stock again if it is still there, or is marked for refund.
  Paying twice (webhook and return page at once) records the order once.
- **Money is integer kobo**, so totals never round.
- **Human in the loop.** The agents read freely but never change anything
  themselves. A change (add to cart, new price, restock, hide a product) becomes
  a proposal with an **Approve / Decline** card. Only the person it was made for
  can answer it, only once, within 15 minutes, and it is checked again when it
  runs: a restock proposed at 4 units is refused if a sale moved the stock since.
- **Guardrails around every message.** In order:
  - *actor:* the business assistant is only for shop owners;
  - *session:* conversations live on the server, and an id from another user is refused;
  - *message:* at most 1,000 characters;
  - *redaction:* card numbers, CVVs, keys, tokens and passwords are removed before anything reaches the model or the database;
  - *audit:* likely prompt injections are recorded.

  Each answer is capped at 5 model calls, 8 tool calls, 3 proposals and
  45 seconds. Daily budgets are counted in messages and in real tokens, per
  user and site-wide. Every tool call and decision goes into an audit log.
  Tool arguments are validated with zod, and text written by sellers is treated
  as data, not instructions.
- **Memory without personal data.** Only preferences the user stated are kept,
  up to 20 per assistant. Notes that look like contact details, addresses,
  payment or identity numbers, or instructions are refused in code. A memory
  page lists every note with a Forget button.
- **Security basics are in place.** Passwords use scrypt. Session tokens are
  random and stored only as hashes. Sign-in is rate-limited per account and per
  address. Sellers can only reach their own products and order items. JSON
  endpoints refuse calls from other sites, and security headers are set.

Product photos in `public/products` are from [Unsplash](https://unsplash.com), under the
[Unsplash License](https://unsplash.com/license). Sellers can add their own with any https link.

### Tech

TypeScript · Next.js 16 (App Router, server actions) · React 19 · PostgreSQL
(`pg`, full-text search) · Tailwind CSS · zod · OpenAI API · Paystack ·
Vitest · GitHub Actions

## Run it locally

Requirements: Node.js 22.9+ and a PostgreSQL database.

```sh
npm install
cp .env.example .env.local      # fill in DATABASE_URL, PAYSTACK_SECRET_KEY, OPENAI_API_KEY, SEED_DEMO_PASSWORD
npm run db:migrate
npm run db:seed                 # demo shopper, two shops, 24 products
npm run dev                     # http://localhost:3000
```

Without `OPENAI_API_KEY` the agents are switched off and the rest of the store works.
The agents need a signed-in user; the demo accounts are on the sign-in page.

## Tests

```sh
npm test            # unit tests; database tests too when TEST_DATABASE_URL is set
npm run typecheck
npm run lint
```

The database tests run against a real Postgres. They cover:
- holding and releasing stock;
- two buyers racing for the last item;
- paying twice, a wrong amount, and late payments;
- sellers being kept to their own data;
- approvals: owner-only, once, expiry, re-checks;
- session ownership, redaction, token budgets and memory.

CI runs everything on each push.

## Deploy for free (no card needed)

1. **Database:** create a free project at [neon.tech](https://neon.tech) in the
   *US East (N. Virginia)* region, next to Vercel's default. Copy the
   **pooled** connection string.
2. **Hosting:** import this repository at [vercel.com](https://vercel.com) (Hobby plan).
   Add these environment variables:
   - `DATABASE_URL`: the Neon connection string
   - `PAYSTACK_SECRET_KEY`: your Paystack **test** secret key
   - `OPENAI_API_KEY`: optional; the agents are off without it
   - `SEED_DEMO_PASSWORD`: a password for the demo accounts
   - `APP_URL`: your site's address, for example `https://shopagent.vercel.app`
   - optional daily budgets: `AGENT_DAILY_LIMIT_PER_USER`, `AGENT_DAILY_LIMIT_TOTAL`,
     `AGENT_DAILY_TOKENS_PER_USER`, `AGENT_DAILY_TOKENS_TOTAL` (see `.env.example`)

   Under *Build and Deployment*, set the **Build Command** to `npm run vercel-build`,
   so each deploy applies the database migrations before building.
3. **Demo data:** run `npm run db:seed` once with `DATABASE_URL` set to the Neon string.
4. **Paystack:** in the dashboard (test mode), set the webhook URL to
   `https://<your-site>/api/paystack/webhook`.
