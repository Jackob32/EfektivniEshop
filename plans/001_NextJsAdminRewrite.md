# Effective Eshop — Rewrite to Modern Next.js Admin (MongoDB retained)

> Suggested rename before implementation: `001_NextJsAdminRewrite.md`

**Status:** PLANNED

## Context

The current app (`/server` + `/client`) is a ~2017-era MERN admin back-office:
Express 4 + Mongoose 5 (no build, no tests) and a CRA v1 / React 16 SPA built on the
CoreUI template with all-class components. It works as a feature reference but is
unshippable as-is:

- **No authentication or authorization anywhere.** Passwords stored **plaintext**;
  `creditCardInfo` stored as a plain string; **hardcoded mLab DB creds** committed and
  logged in `server/config.js`; CORS wide open; `settings.js` does `require()` on a URL
  param (path-traversal/RCE surface).
- Vestigial Redux (only `redux-form` + two trivial reducers), data fetched imperatively
  into `this.state` via a `MyFetch` wrapper; two overlapping UI kits (Reactstrap +
  Semantic UI); multiple table libs; lots of dead code and schema/controller mismatches.
- Rich `discount` model that is **never applied** to any price/order.

**Goal:** rework into a modern, secure, type-safe **admin-only** management system:
Next.js 15 (App Router) full-stack monorepo, **MongoDB retained**, TypeScript strict,
Tailwind + shadcn/ui, TanStack Query. Done as a **phased strangler-fig migration** —
the app stays runnable at every phase; we port one domain at a time rather than a
big-bang rewrite. Intended outcome: one Vercel-deployable Next.js app + Mongo Atlas,
with auth, real input validation, applied discounts, and tests on every endpoint.

## Decisions (locked)

| Area | Decision | Reason |
|---|---|---|
| Scope | **Admin back-office only** | Matches existing; no storefront |
| Architecture | **Next.js 15 App Router full-stack monorepo** | Admin CRUD → the Next app *is* the backend; no separate API needed at end state |
| Database | **MongoDB (retained)** | User choice; existing data shapes |
| Data layer | **Mongoose 8 + TS + Zod** (reject Prisma Mongo) | Recursive tree, embedded line items, discriminated settings all fight Prisma's Mongo connector |
| Validation | **Zod** = single source of truth (client + service layer) | Mongoose schema-only validation is the legacy bug class |
| Auth | **Auth.js (NextAuth v5)**, Credentials + **argon2id**, **JWT sessions** | Admin-only, fixed users, serverless-friendly |
| Migration | **Strangler-fig, phased**; legacy Express runs locally behind a Next proxy until each domain is ported | Keeps app runnable; no Railway needed |

## Target architecture

The Next.js app is the backend. **Read paths → Route Handlers** (`app/api/.../route.ts`)
consumed by TanStack Query (independently HTTP-testable per the "every endpoint tested"
rule). **Mutations → Server Actions** where forms benefit (revalidation), but both
adapters call the **same `services/*` functions** so logic is never duplicated. All
errors flow through one envelope helper — structurally kills the legacy double-`next(err)`
send-twice bug.

```
/  (new app at repo root; legacy moved to /legacy, kept runnable during transition)
  app/
    (auth)/login/page.tsx
    (dashboard)/
      layout.tsx                 # nav shell + session guard
      page.tsx                   # dashboard
      products/{page,new,[id]}/  categories/  orders/{page,[id]}/  users/{page,new,[id]}/
      discounts/{page,new,[id]}/ statistics/
      settings/{general,info,social,design,props,transports,payments,states}/
    api/
      auth/[...nextauth]/route.ts
      products/route.ts (+ [id]/route.ts)  categories/  orders/  users/  discounts/
      settings/[table]/route.ts  # table = typed enum, dispatched via lookup map (NO require())
      stats/[type]/route.ts      upload/route.ts
      _legacy/[...path]/route.ts # transitional proxy → local Express, removed at cutover
  lib/        db.ts (cached serverless Mongoose conn) · auth.ts · rbac.ts · api-client.ts · query-keys.ts
  models/     # Mongoose models
  schemas/    # Zod schemas + inferred shared types
  services/   # domain logic: pricing/discounts, order numbering, category path math
  components/ ui/ (shadcn) · data-table/ · forms/
  scripts/    # one-off backfills (passwords, card unset, category flatten, image export, seed-admin)
  test/       api/ · services/ · e2e/
  legacy/     # former /server + /client
```

## Data model redesign (clean, still MongoDB)

- **Categories:** drop the recursive single-document tree. One doc per category:
  `{ _id, title, description, slug, parentId|null, path "/a/b/", depth, order }`.
  `parentId` for edits, materialized `path` for subtree/breadcrumb queries. Move/reorder =
  transactional update of `parentId`/`path`/`order`. Backfill walks legacy tree, builds
  `oldNodeId → newId` map, rewrites `product.category[]` refs.
  Port from `server/models/category.js`, `controllers/category.js`.
- **Order line items:** keep the denormalized snapshot (correct e-commerce practice) as a
  typed Mongoose subdoc array; replace `image: Buffer` with stored **URL**. Keep Czech bank
  symbols (`variablecode/constantcode/specificcode`). Fix broken `status(ref Statuses)`.
- **Money:** integer **minor units** everywhere (haléř/cents), never float — audit every
  price field on each port.
- **Order numbering:** `general.ordersCounter` via atomic `findOneAndUpdate($inc)` in
  `services/orders` (no read-modify-write race under serverless).
- **Settings:** single `settings` collection via **Mongoose discriminators**; discriminator
  key is a **closed Zod/TS enum** (`general|info|social|design`) dispatched by lookup map —
  eliminates the `require()` path-traversal. Drop dup `models/settings/static.js`.
- **Discounts (net-new logic):** build `services/pricing.ts` →
  `computeOrderTotals(lineItems, appliedCodes, settings)` honoring scope (product/category/all),
  validity window, `canStack`, `discountType` (percent/number/gift/shipping), `limit`, and VAT
  (`general.fee`). Coupon redemption decrements `limit` atomically; store applied-discount audit
  on the order. (Legacy `discount` model exists but is never applied.)

### Security fixes (mandatory, Phase 0–1)

- `password` (plaintext) → `passwordHash` (**argon2id**). One-way backfill hashes existing
  plaintext in place, then drop the field; force admin reset per policy.
- **Delete `creditCardInfo` entirely** (PCI scope — admin tool must never store PANs).
  Backfill `$unset` on all docs. Tokenize via processor only if "card on file" ever needed.
- Remove hardcoded mLab creds; all secrets via env (`MONGODB_URI`, `AUTH_SECRET`). Same-origin
  in Next (no wildcard CORS).

## Auth & RBAC

- Auth.js v5 **Credentials** provider, argon2 verify against `User.passwordHash`. No public signup.
- **JWT sessions** carrying `userId` + `role`. Roles reuse legacy enum minus `customer`:
  `admin | seller | carrier` (customers are data, not logins).
- `middleware.ts` guards the whole `(dashboard)` group (unauth → `/login`); per-resource role
  checks live in `lib/rbac.ts` and are enforced in the **service layer** (never trust client).
- Seed first admin via `scripts/seed-admin.ts`.

## Reusable patterns (build once, Phase 1)

1. **Typed data-table** (`components/data-table/`): TanStack Table + shadcn `<Table>`,
   server-side pagination/sort/filter via route-handler query params. Replaces `FilterTable` /
   `react-bootstrap-table` / `react-filterable-table`.
2. **Form pattern** (`components/forms/`): react-hook-form + `@hookform/resolvers/zod` + shadcn
   `Form`; same Zod schema validates client + service. Replaces `redux-form`.
3. **Query layer** (`lib/api-client.ts` + `query-keys.ts`): typed fetch + TanStack Query hooks
   with invalidation/optimistic updates + centralized error toasts. Replaces `client/src/functions.js`
   (`MyFetch`). **Do not port Redux/sagas** — vestigial.
4. **Image upload** (`app/api/upload/route.ts` + Vercel Blob/S3/R2): URL on docs instead of
   Buffer-in-Mongo.
5. **Rich text:** replace draft-js with **Tiptap** where a WYSIWYG is needed.

## Phased migration sequence (each phase shippable & verifiable)

- **Phase 0 — Scaffold + Auth + Strangler proxy.** Next 15 + TS strict + Tailwind + shadcn init;
  `lib/db.ts` cached connection; Auth.js shell + login + middleware-protected empty `(dashboard)`
  with nav; `api/_legacy/[...path]` proxy → local Express so all legacy screens still work. Run
  password-hash backfill + card-field unset here. *Verify:* log in; dashboard renders; legacy
  screens reachable via proxy.
- **Phase 1 — Settings & taxonomy (props).** Build the data-table + form + query patterns on this
  small surface. Typed settings singletons; product attributes (`prop`). Retire those proxy routes.
  From `controllers/settings.js`, `prop.js`, `views/Settings/*`.
- **Phase 2 — Categories.** Run tree→flat backfill; flat API + rebuilt sortable-tree editor over
  `parentId`/`path`. From `models/category.js`, `views/Categories/*`.
- **Phase 3 — Products (+ image migration).** Depends on categories + props. CRUD; export
  Buffer images → blob storage + URL; consolidate duplicate `NewProduct`/`NewProduct2`.
  From `models/product.js`, `controllers/product.js`, `views/Products/*`.
- **Phase 4 — Users/customers.** CRUD + comments (passwords already hashed). From `models/user.js`,
  `comment.js`, `views/Users/*`.
- **Phase 5 — Orders (largest).** Depends on products, users, transports, payments, settings.
  Typed embedded line items, atomic numbering, comments thread, status flow, bank symbols.
  From `models/order.js` + `controllers/{order,transport,payment,state}.js`, `views/Orders/*`.
- **Phase 6 — Discounts that apply.** Build `services/pricing.ts`, wire into order totals (Phase 5),
  coupon redemption, discount admin UI. From `models/discount.js`, `controllers/discount.js`.
- **Phase 7 — Statistics.** Port `stats/:type/:length` aggregations to a route handler; rebuild
  charts with Recharts (drop chart.js 2). From `controllers/stats.js`, `views/Statistics/*`.
- **Phase 8 — Cutover & retire.** Remove `_legacy` proxy; delete `/legacy`. Drop never-ported dead
  code (`controllers/{todo,fileupload}.js`, `models/todo.js`, `models/settings/static.js`,
  `middleware/fields.js`, `lib/filters/*`). End state: Vercel + Mongo Atlas only.

**Reuse:** Mongo data, domain shapes, stats aggregation pipelines, Czech business rules
(VAT, bank symbols, numbering). **Rebuild:** all React (class→function+TS), all UI, all data access.

## Verification

- **Vitest** unit tests on `services/*` (pricing/discounts, numbering, category path math, RBAC)
  and Zod schemas; **mongodb-memory-server** for model/service integration.
- **HTTP test per route handler** (per the rule): happy path + invalid input + authz
  (unauth → 401, wrong role → 403). One spec per resource in `test/api/`.
- **Playwright** E2E: login, create/edit product, build category tree, place/edit an order with a
  discount applied, settings save — against a seeded ephemeral DB.
- **Per-phase gate:** `tsc --noEmit` + lint + Vitest + Playwright smoke green, AND the legacy proxy
  entry for that domain removed. Optional: snapshot legacy endpoint responses and assert parity
  before flipping each proxy route.

## Risks / flags

- **Discount engine is net-new** — highest business risk (stacking, gift/shipping types, VAT
  interaction, coupon-limit races). Most test coverage; do it after order totals exist (Phase 6).
- **Password backfill is one-way** (plaintext→hash once); decide forced-reset policy + maintenance window.
- **Card-data deletion** is a PCI/legal action — confirm nothing depends on it before `$unset`.
- **Category cutover is destructive** (tree→flat) — snapshot DB, keep `oldId→newId` map, rewrite
  product refs transactionally.
- **Mongoose + Vercel serverless** — must use cached-global connection; watch Atlas connection limits.
- **Image migration** — Buffers bloat docs (16 MB BSON limit); batch the export.
- **Auth.js v5 is recent** — pin version; configure CSRF/session carefully.

---

# Execution Plan: Self-Contained Phases + Multi-Agent Orchestration

This section turns the migration above into **independently shippable, independently
verifiable phase units**, declares which can run **in parallel** vs **in sequence**, and
defines how to drive them with a **leader (orchestrator) agent + worker agents** that
implement and test each phase automatically.

> On approval I will split each phase below into its own file in `plans/`
> (`00_…md` … `09_…md`) plus `ORCHESTRATION.md`, so each file is a complete, self-contained
> agent brief. The content of each file is specified below.

## Phase catalog

| ID | Phase | Depends on | Wave | Parallel? | Worker branch |
|----|-------|-----------|------|-----------|---------------|
| **P0** | Scaffold + Auth + Strangler proxy | — | A | solo (blocks all) | `feat/p0-scaffold` |
| **P1** | Reusable patterns + Settings + Props | P0 | B | solo (owns shared infra) | `feat/p1-patterns` |
| **P2** | Categories | P1 | C | ✅ parallel | `feat/p2-categories` |
| **P3** | Users / customers | P1 | C | ✅ parallel | `feat/p3-users` |
| **P4** | Lookups: transports, payments, states | P1 | C | ✅ parallel | `feat/p4-lookups` |
| **P5** | Products (+ image storage) | P2, P4 | D | solo-ish | `feat/p5-products` |
| **P6** | Orders | P3, P4, P5, P1 | E | solo (integration heavy) | `feat/p6-orders` |
| **P7** | Discounts / pricing engine | P6 | F | ✅ parallel | `feat/p7-discounts` |
| **P8** | Statistics | P6 | F | ✅ parallel | `feat/p8-stats` |
| **P9** | Cutover & retire legacy | P2–P8 | G | solo (last) | `feat/p9-cutover` |

### Dependency graph / parallel waves

```
Wave A  P0 ───────────────────────────────────────────────► (foundation, solo)
Wave B            P1 ───────────────────────────────────────► (shared patterns, solo)
Wave C                 ┌─ P2 Categories ─┐
                       ├─ P3 Users       │  (3 agents in parallel)
                       └─ P4 Lookups ────┘
Wave D                          P5 Products  (needs P2 + P4)
Wave E                                 P6 Orders  (needs P3,P4,P5,P1; solo)
Wave F                                      ┌─ P7 Discounts ─┐  (2 agents parallel)
                                            └─ P8 Statistics ┘
Wave G                                             P9 Cutover  (solo, last)
```

**Why this split:** P0 and P1 must be solo and sequential — P0 creates the repo/app/auth
skeleton everything imports; P1 builds the shared `components/data-table`, `components/forms`,
`lib/api-client`/query layer, and image-upload that every later phase reuses, so it can't be
raced. After P1, each feature domain lives in its **own** `app/(dashboard)/<domain>/`,
`app/api/<domain>/`, `models/<domain>.ts`, `schemas/<domain>.ts`, `services/<domain>.ts`,
`test/api/<domain>.*` — so P2/P3/P4 touch disjoint files and parallelize cleanly. P5 needs
the category + prop/lookup contracts; P6 integrates almost everything (keep solo); P7/P8 both
sit on top of orders and are independent of each other.

### Shared-file collision policy (critical for parallel waves)

Parallel agents must not fight over these few shared files:
- `app/(dashboard)/nav.config.ts` — **nav registry**: P1 creates it; each later phase appends
  its entry. To avoid merge churn, each phase writes its nav item to a per-domain module that
  the registry imports, OR the **leader applies the one-line nav edit at merge time**.
- `package.json` deps, `lib/rbac.ts` (resource→role map), `middleware.ts` matcher.
  Phases declare needed deps/RBAC entries in their PR notes; **the leader reconciles these at
  merge**, agents do not edit them ad hoc.
- **Isolation:** every worker runs in its **own git worktree** (`isolation: "worktree"`) on its
  own branch → no working-tree contention. Leader merges branches into `integration/v2`
  sequentially and re-runs the full suite after each merge.

## Per-phase file contents (each becomes one file in `plans/`)

Every phase file follows the same template:
**Objective · Build (new files) · Reuse (legacy refs) · Out of scope · Acceptance criteria ·
Verify (exact commands) · Done = all green.**

- **P0 — `00_Scaffold_Auth_Proxy.md`**
  *Objective:* runnable Next 15 app, login works, legacy screens reachable via proxy, secrets fixed.
  *Build:* Next App Router + TS strict + Tailwind + shadcn init; `lib/db.ts` cached Mongoose
  conn; Auth.js v5 Credentials + argon2 (`lib/auth.ts`, `app/(auth)/login`, `middleware.ts`);
  empty `(dashboard)` shell + `nav.config.ts`; `api/_legacy/[...path]/route.ts` proxy to local
  Express; `scripts/seed-admin.ts`, `scripts/hash-passwords.ts`, `scripts/unset-card-data.ts`.
  *Verify:* `npm run dev` + legacy Express up → log in as seeded admin; every legacy screen loads
  through proxy; `tsc --noEmit`, lint, a smoke Playwright login test green.
- **P1 — `01_Patterns_Settings.md`**
  *Build:* `components/data-table/` (TanStack Table + shadcn), `components/forms/` (RHF + zod),
  `lib/api-client.ts` + `lib/query-keys.ts` (TanStack Query), `app/api/upload` (Vercel Blob);
  then settings discriminators (typed enum, no `require()`) + props CRUD as the proving slice.
  *Reuse:* `controllers/settings.js`, `prop.js`, `views/Settings/*`.
  *Verify:* HTTP tests for `/api/settings/[table]` + `/api/props` (200/400/401/403); settings &
  props screens drive the new data-table/form; pattern docs in file headers.
- **P2 — `02_Categories.md`** flat `parentId`/`path` model + backfill `scripts/migrate-categories.ts`
  + rebuilt tree editor. *Verify:* backfill idempotency test, subtree/move service tests, route tests.
- **P3 — `03_Users.md`** user CRUD (staff + customer records) + comments; passwords hashed.
  *Verify:* route tests incl. authz, no plaintext password ever returned.
- **P4 — `04_Lookups.md`** transports, payments, states CRUD (simple, shared by orders).
  *Verify:* route tests per resource.
- **P5 — `05_Products.md`** product CRUD; Buffer→Blob image migration `scripts/migrate-images.ts`;
  money in minor units; consolidate `NewProduct`/`NewProduct2`. *Verify:* image-export test, route tests.
- **P6 — `06_Orders.md`** typed embedded line items, atomic order numbering (`$inc`), status flow,
  bank symbols, comments thread. *Verify:* numbering race test, totals (pre-discount) test, route tests.
- **P7 — `07_Discounts.md`** `services/pricing.ts` (scope/validity/stacking/limit/VAT) wired into
  order totals; coupon redemption. *Verify:* heavy unit matrix on pricing, atomic limit-decrement test.
- **P8 — `08_Statistics.md`** port `stats/[type]/[length]` aggregations; Recharts UI.
  *Verify:* aggregation output parity test vs legacy snapshot, route test.
- **P9 — `09_Cutover.md`** remove `_legacy` proxy, delete `/legacy`, drop dead code; final CI green.
  *Verify:* no reference to `_legacy` remains; full suite + Playwright critical-path green.

## Orchestration: leader agent + worker agents

### Model

- **Leader (orchestrator)** = one Claude Code session that owns sequencing, merging, and the
  final integration test gate. It reads `plans/ORCHESTRATION.md` (the wave table) and, per wave,
  spawns workers, waits, merges into `integration/v2`, re-tests, then advances.
- **Worker** = one `Agent` per phase, `subagent_type: "general-purpose"`,
  `isolation: "worktree"` (own branch/worktree), prompt = that phase's `plans/NN_*.md` file +
  fixed rules (below). Parallel-wave workers are launched **in a single message** and run
  `run_in_background: true`; the harness re-invokes the leader as each finishes.
- **Reviewer (optional, recommended)** = after each merge, leader spawns a second `Agent`
  (`subagent_type: "Explore"` or general-purpose) that independently re-runs the test suite and
  does a focused code review against the phase's acceptance criteria — satisfies the
  "every endpoint tested" rule with an independent check.

### Fixed worker rules (appended to every worker prompt)

1. Implement only your phase file. Stay inside your declared file boundaries.
2. Do not edit shared files (`nav.config.ts` registry line, `package.json`, `lib/rbac.ts`,
   `middleware.ts`) — instead list required changes at the end of your final report for the leader.
3. Money = integer minor units. Validate all input with zod. No `any`. Hash/never-log secrets.
4. Before reporting done, run and pass: `npm run typecheck && npm run lint && npm run test`
   (+ `npm run test:e2e` if your phase has a Playwright spec). Paste the final test output.
5. Commit on your branch with a conventional message. Report: branch name, files added,
   shared-file changes needed, test results.

### Test gates (the "test the outputs as specified" part)

Per-phase, enforced by the worker and re-verified by the leader on `integration/v2`:
- `npm run typecheck` (`tsc --noEmit`) · `npm run lint`
- `npm run test` — Vitest: `services/*` unit + zod + **HTTP route tests** (happy / invalid →400 /
  unauth →401 / wrong-role →403) using **mongodb-memory-server**.
- `npm run test:e2e` — Playwright smoke for that domain.
- A phase is **Done** only when green AND its `_legacy` proxy route is removed (P1–P8).

### How to actually launch it (Claude Code mechanics)

Two equivalent ways — pick one:

**A. Single orchestrator session, worktree subagents (recommended, all local):**
Start a normal Claude Code session and give it the leader prompt, e.g.:
> "You are the leader. Execute `plans/ORCHESTRATION.md`. Run waves in order. For each phase
> spawn an Agent with `isolation: worktree`, prompt = the phase's plans file + the worker rules.
> Launch parallel-wave phases in one message with `run_in_background: true`. When all workers in
> a wave finish, merge their branches into `integration/v2`, re-run the full test suite, fix
> conflicts (nav/package.json/rbac), then start the next wave. Stop and report if any wave fails."

The leader uses the `Agent` tool (worktree isolation + background) for workers and `SendMessage`
to follow up with a worker without losing its context. This whole thing can be kicked off from
*this* session.

**B. Cloud sessions, PR per phase (like the Ultraplan run you just did):**
Launch each phase as a background **remote** agent (`isolation: "remote"`) or a separate
cloud Claude Code session seeded with the phase file; each returns a PR. You (or a leader
session) merge PRs in wave order, letting CI run the gates. Better for review-heavy / async work;
more overhead than A.

**Reusable agent types (optional):** define `/agents` entries `phase-implementer` and
`phase-reviewer` so the leader can reference them by `subagent_type` instead of re-pasting rules.

### Concrete first move after approval

1. I write the 10 phase files + `ORCHESTRATION.md` into `plans/`.
2. You start a leader session (or tell me to act as leader here) and point it at
   `plans/ORCHESTRATION.md`.
3. Leader runs P0 → P1 solo, then fans out Wave C (P2/P3/P4) as 3 background worktree agents,
   merges + tests, and continues down the wave table to P9.
