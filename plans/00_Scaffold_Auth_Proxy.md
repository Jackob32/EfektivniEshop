# Phase 0 — Scaffold + Auth + Strangler Proxy

**Status:** PLANNED  
**Wave:** A (solo, blocks all other phases)  
**Branch:** `feat/p0-scaffold`  
**Depends on:** nothing — this is the foundation

---

## Objective

Produce a runnable Next.js 15 app at the repo root that:
1. Has a working login screen (Auth.js v5 Credentials, argon2id).
2. Middleware-protects the `(dashboard)` route group — unauthenticated → `/login`.
3. Proxies every `/api/*` request to the still-running legacy Express server (port 3001)
   via `app/api/_legacy/[...path]/route.ts` — so all existing admin screens remain reachable
   while we port them one domain at a time.
4. Has the security fixes applied: password-hash backfill, card-data unset, hardcoded DB creds gone.

At the end of this phase the app is **deployable** (Vercel + Mongo Atlas) even though it only
shows legacy screens behind the proxy. Every subsequent phase removes one proxy route and adds a
native Next.js implementation.

---

## New files to create

```
# App skeleton
next.config.ts
tsconfig.json
.env.example                      # MONGODB_URI, AUTH_SECRET, LEGACY_API_URL
tailwind.config.ts
postcss.config.mjs
components.json                   # shadcn config

# App router
app/layout.tsx                    # root layout (TailwindCSS, ThemeProvider)
app/(auth)/login/page.tsx         # login form (RHF + zod)
app/(auth)/login/actions.ts       # signIn server action
app/(dashboard)/layout.tsx        # nav shell — imports nav.config.ts
app/(dashboard)/page.tsx          # dashboard placeholder
app/(dashboard)/nav.config.ts     # nav registry (initially empty list, extended by later phases)

# Auth + DB
lib/auth.ts                       # Auth.js v5 config: Credentials + argon2 + role in token
lib/db.ts                         # cached Mongoose connection (serverless-safe global pattern)
lib/rbac.ts                       # can(role, action, resource) — roles: admin|seller|carrier
lib/api-error.ts                  # shared error envelope helper

# Proxy (strangler fig)
app/api/_legacy/[...path]/route.ts  # forwards to LEGACY_API_URL (process.env)

# Auth.js route handler
app/api/auth/[...nextauth]/route.ts

# Backfill scripts (run once, then discard)
scripts/seed-admin.ts             # creates the first admin user with hashed password
scripts/hash-passwords.ts         # hashes all existing plaintext passwords in User collection
scripts/unset-card-data.ts        # $unset creditCardInfo on all User + Settings/info docs

# Tests
test/smoke/login.spec.ts          # Playwright: open /login, submit, land on /
```

---

## Out of scope

- Any feature domain (products, orders, categories, users, discounts, settings, stats).
- Any Mongoose model beyond `User` (needed for auth credential verification only).
- shadcn component library installation beyond `button`, `form`, `input`, `label` (just enough for login).

---

## Reuse from legacy

- `server/models/user.js` → extract field shapes to inform `models/user.ts` (TypeScript).
  Only the `email`, `passwordHash`, `role`, `firstname`, `lastname` fields are needed in P0.
  Full user model is built in P3.
- `.env` → migrate `PORT`, `NODE_ENV`; replace `MONGODB_URI` (remove hardcoded creds from
  `server/config.js`). Add `AUTH_SECRET` (random 32-byte hex).
- `server/config.js` lines 29-34 → confirm hardcoded mLab URI is gone; only `MONGODB_URI` env var.

---

## Implementation notes

### lib/db.ts — serverless-safe connection

```typescript
// Use the cached-global pattern to avoid connection storms on Vercel.
// mongoose.connect() is idempotent after the first call on the same URI.
import mongoose from 'mongoose';

const MONGODB_URI = process.env.MONGODB_URI!;
declare global { var _mongooseConn: typeof mongoose | undefined }

export async function connectDB() {
  if (global._mongooseConn) return global._mongooseConn;
  global._mongooseConn = await mongoose.connect(MONGODB_URI);
  return global._mongooseConn;
}
```

### lib/auth.ts — Auth.js v5 Credentials

```typescript
// JWT sessions carry { id, email, role } — no DB lookup on every request.
// argon2.verify() against User.passwordHash.
// Pin @auth/nextjs-adapter + next-auth@5 exact version.
```

### app/api/_legacy/[...path]/route.ts — proxy

```typescript
// Forward request to process.env.LEGACY_API_URL (e.g. http://localhost:3001)
// with original method, headers, body. Return response as-is.
// Remove this file in P9 (cutover).
```

### middleware.ts — route protection

```typescript
// Protect everything under (dashboard).
// Public: /login, /api/auth/**.
// On 401 from a fetch, redirect to /login.
```

### scripts/hash-passwords.ts

```typescript
// Connect to DB. Find all Users where passwordHash does not exist and password exists.
// Hash password with argon2.hash(). $set passwordHash, $unset password. Log count.
// Idempotent: safe to re-run.
```

---

## Acceptance criteria

- [ ] `npm run dev` (with legacy Express running on :3001) → app loads, no console errors.
- [ ] `/login` → enter seeded admin email+password → redirect to `/` (dashboard).
- [ ] Unauthenticated request to `/` → redirect to `/login`.
- [ ] Any legacy API path (e.g. `/api/products`) → proxied to :3001, data returned.
- [ ] `tsc --noEmit` → 0 errors.
- [ ] `npm run lint` → 0 errors.
- [ ] `npm run test` → smoke Vitest test: `lib/auth.ts` credential verify mock (success + wrong password).
- [ ] `npm run test:e2e` → Playwright login spec green.
- [ ] No hardcoded credentials anywhere in source. `server/config.js` uses `process.env.MONGODB_URI`.
- [ ] `scripts/hash-passwords.ts` runs without error on an empty DB.
- [ ] `scripts/unset-card-data.ts` runs without error on an empty DB.

---

## Verify commands

```bash
# Type-check
npm run typecheck

# Lint
npm run lint

# Unit tests
npm run test

# E2E (requires running dev server: npm run dev in another terminal)
npm run test:e2e -- --project=chromium test/smoke/login.spec.ts
```

---

## Shared-file changes needed (report to leader at merge)

- `package.json` (root): new deps to add — `next`, `react`, `react-dom`, `next-auth@5`,
  `@auth/mongodb-adapter`, `mongoose`, `argon2`, `zod`, `@hookform/resolvers`,
  `react-hook-form`, `@tanstack/react-query`, `@tanstack/react-table`,
  `tailwindcss`, `shadcn`, and dev deps: `typescript`, `@types/*`, `vitest`,
  `@vitejs/plugin-react`, `playwright`, `@playwright/test`, `mongodb-memory-server`.
- `lib/rbac.ts`: created here; later phases add resource entries.
- `app/(dashboard)/nav.config.ts`: created here as empty array; later phases append entries.
- `middleware.ts`: created here; later phases may update the matcher to add public API routes.

---

## Done = all acceptance criteria checked + worker rules 1-7 satisfied.
