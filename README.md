# ShopAgent: e-commerce with an AI shopping agent

A small but complete marketplace for Nigeria where an **AI agent shops for you**.
Tell it "running shoes under ₦30,000" or "a gift for my mum"; it searches the
catalogue, compares, and adds items to your cart. Sellers get a dashboard and a
**business assistant** that answers "how did I do this week?" from their real
sales data. Checkout runs through **Paystack**.

> **Live demo:** _add your Vercel link here_ · payments run in Paystack test mode
> (card `4084 0840 8408 4081`, any future date, CVV `408`; no real money moves).
> Demo accounts are shown on the sign-in page.

## What it does

**Shoppers**
- Full-text product search with categories, product pages, cart, order history
- A shopping agent that searches, recommends and manages the cart through tool calls
- Checkout through Paystack, with delivery charged per shop (₦1,500)

**Sellers**
- Open a shop, add and edit products, hide or relist them
- See paid orders with only their own items, mark them shipped and delivered
- Revenue, payout after the 5% commission, best sellers and low-stock alerts
- A read-only business assistant over sales, inventory and orders

## How it is built

```
src/
  app/            pages, server actions and API routes (Next.js App Router)
  components/     UI pieces (agent chat, product card, forms)
  services/       business logic: checkout, Paystack, the agents
    agent/        tool-calling loop, shopping tools, seller tools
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
- **The agent is a tool-calling loop with guard rails.** It uses OpenAI's
  function calling with at most 5 steps. Every tool argument is validated with
  zod before it runs, and tools act only for the signed-in user. Seller-written
  text is treated as data, not instructions. Each user and the whole site have
  daily message limits, to cap cost.
- **Security basics are in place.** Passwords use scrypt. Session tokens are
  random and stored only as hashes. Sign-in is rate-limited per account and per
  address. Sellers can only reach their own products and order items. JSON
  endpoints refuse calls from other sites, and security headers are set.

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
- the agent's cart tools.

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

   Under *Build and Deployment*, set the **Build Command** to `npm run vercel-build`,
   so each deploy applies the database migrations before building.
3. **Demo data:** run `npm run db:seed` once with `DATABASE_URL` set to the Neon string.
4. **Paystack:** in the dashboard (test mode), set the webhook URL to
   `https://<your-site>/api/paystack/webhook`.
