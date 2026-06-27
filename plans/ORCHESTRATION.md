# Orchestration Index — Effective Eshop Next.js Rewrite

**Leader prompt (copy-paste to start):**
> You are the leader agent for the Effective Eshop rewrite. Execute this orchestration plan
> wave by wave. For each phase: spawn a worker Agent with `isolation: "worktree"`, prompt =
> the contents of the phase file listed below + the fixed worker rules from this document.
> For parallel waves, launch all workers in a **single message** with `run_in_background: true`.
> When all workers in a wave finish, merge their branches into `integration/v2`, reconcile shared-file
> changes (nav.config.ts, package.json, lib/rbac.ts, middleware.ts), run the full test suite
> (`npm run typecheck && npm run lint && npm run test && npm run test:e2e`), and advance to the
> next wave. Stop and report if any wave fails tests — do not advance on red.

---

## Wave table

| Wave | Phase(s) | File(s) | Mode | Branch(es) |
|------|----------|---------|------|------------|
| **A** | P0 | `00_Scaffold_Auth_Proxy.md` | solo, sequential | `feat/p0-scaffold` |
| **B** | P1 | `01_Patterns_Settings.md` | solo, sequential | `feat/p1-patterns` |
| **C** | P2, P3, P4 | `02_Categories.md`, `03_Users.md`, `04_Lookups.md` | **3 agents in parallel** | `feat/p2-categories`, `feat/p3-users`, `feat/p4-lookups` |
| **D** | P5 | `05_Products.md` | solo | `feat/p5-products` |
| **E** | P6 | `06_Orders.md` | solo | `feat/p6-orders` |
| **F** | P7, P8 | `07_Discounts.md`, `08_Statistics.md` | **2 agents in parallel** | `feat/p7-discounts`, `feat/p8-stats` |
| **G** | P9 | `09_Cutover.md` | solo, last | `feat/p9-cutover` |

## Dependency graph

```
Wave A  P0 ──────────────────────────────────────────────────────────► (foundation, solo)
Wave B            P1 ─────────────────────────────────────────────────► (shared infra, solo)
Wave C                 ┌─ P2 Categories ─┐
                       ├─ P3 Users       │  (3 agents in parallel, disjoint files)
                       └─ P4 Lookups ────┘
Wave D                          P5 Products  (needs P2 + P4)
Wave E                                 P6 Orders  (needs P3 + P4 + P5 + P1)
Wave F                                      ┌─ P7 Discounts ─┐  (2 agents in parallel)
                                            └─ P8 Statistics ┘
Wave G                                             P9 Cutover  (final, solo)
```

## Shared-file collision policy (leader enforces at merge)

Workers **must not edit** these files directly — list required changes in their final report:
- `app/(dashboard)/nav.config.ts` — leader appends nav entries after each merge
- `package.json` — leader adds declared deps after each merge
- `lib/rbac.ts` — leader adds resource→role entries after each merge
- `middleware.ts` — leader updates protected route matchers after each merge

Each worker runs in its own git worktree (`isolation: "worktree"`) → no working-tree contention.
After all workers in a wave finish, leader merges their branches sequentially into `integration/v2`.

## Integration branch

`integration/v2` is the running integration target. Leader merges phases into it sequentially
within each wave and runs the full test suite after each merge. Do not deploy from phase branches.

## Fixed worker rules (append to every worker prompt)

```
WORKER RULES — read before starting, follow exactly:

1. Implement ONLY what your phase file specifies. Stay inside the declared new-file list.
2. Do NOT edit shared files: app/(dashboard)/nav.config.ts, package.json, lib/rbac.ts,
   middleware.ts. Instead, list every change you need to those files in your final report
   so the leader can apply them at merge time.
3. Money = integer minor units (haléř/cents) everywhere. Never float for prices.
4. Validate all API inputs with Zod. No TypeScript `any` without a justification comment.
   Hash secrets; never log them.
5. Before reporting done, run ALL of:
     npm run typecheck   (tsc --noEmit, must be 0 errors)
     npm run lint        (must be 0 errors)
     npm run test        (Vitest — must be all green)
     npm run test:e2e    (Playwright — if your phase has an e2e spec)
   Paste the final output of each command in your report.
6. Commit on your feature branch with a conventional commit message.
7. Final report must include:
   - Branch name
   - List of files added/modified
   - Shared-file changes needed (for the leader to apply)
   - Pasted test output (all suites)
   - Any risks or deferred items
```

## Reviewer pattern (optional, recommended after each merge)

After each wave merges into `integration/v2`, optionally spawn a reviewer Agent with:
> "Review the just-merged code in `integration/v2` against the acceptance criteria in
> `plans/NN_*.md`. Re-run the test suite and report: all tests green? Any acceptance criteria
> not met? Any shared-file changes the leader missed? Do NOT make code changes."

---

## Repo conventions (all workers must follow)

- **Framework:** Next.js 15 App Router, TypeScript strict (`"strict": true`), Tailwind, shadcn/ui
- **Database:** Mongoose 8 + MongoDB. Connection via `lib/db.ts` (cached global, serverless-safe pattern).
- **Auth:** Auth.js (NextAuth) v5, Credentials provider, argon2id, JWT sessions.
- **Validation:** Zod is the single source of truth. Same schema used client-side (RHF resolver) and server-side (route handler / service layer).
- **State / data fetching:** TanStack Query. No Redux, no sagas.
- **Forms:** react-hook-form + `@hookform/resolvers/zod` + shadcn Form primitives.
- **Tables:** TanStack Table wrapped by `components/data-table/`.
- **Testing:** Vitest + mongodb-memory-server (unit/integration), Playwright (e2e).
- **Images:** Vercel Blob (URLs stored on documents, no Buffer-in-Mongo).
- **Error envelope:** every route handler wraps service calls in the shared `lib/api-error.ts` helper → consistent `{ error: string, details?: ... }` shape.
- **RBAC enforcement:** in the service layer, not just middleware. Use `lib/rbac.ts` `can(role, action, resource)`.
