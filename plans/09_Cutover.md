# Phase 9 — Cutover & Retire Legacy

**Status:** PLANNED  
**Wave:** G (solo, final — all P0–P8 must be merged into `integration/v2`)  
**Branch:** `feat/p9-cutover`  
**Depends on:** ALL previous phases on `integration/v2`

---

## Objective

Remove the strangler proxy, delete the legacy `/legacy` directory, clean up dead code,
and verify the full suite is green with no references to the old Express app.
After this phase the repo is the new app only: Next.js 15 + Mongoose + Mongo Atlas,
deployable as a single Vercel project.

---

## Files to delete

```
app/api/_legacy/[...path]/route.ts      # the strangler proxy — must be gone
legacy/                                  # former /server + /client — delete entire directory
scripts/legacy-stats-snapshot.ts        # one-time script; keep the .json snapshot in scripts/
                                        # but delete the script itself
```

### Dead legacy code that must be deleted (was in /server, now in /legacy)

- `legacy/server/controllers/todo.js` — references undefined `app`, `express`, `todoModel`, `logError`
- `legacy/server/controllers/fileupload.js` — entirely commented out
- `legacy/server/models/todo.js` — never routed
- `legacy/server/models/settings/static.js` — byte-for-byte dup of design.js
- `legacy/server/middleware/fields.js` — defined but never registered
- `legacy/server/lib/filters/url.js` + `diacritics.js` — unused by any controller
- `legacy/client/src/views/Products/NewProduct2/` — consolidated into Products in P5

---

## Steps

1. **Verify no proxy deps remain:** grep the entire codebase for `_legacy` — must be zero hits.
2. **Remove proxy file** `app/api/_legacy/[...path]/route.ts`.
3. **Delete `/legacy` directory** (formerly `/server` + `/client`).
4. **Run full test suite.** All Vitest + Playwright tests must be green with the legacy proxy gone.
5. **Update root `package.json`:** remove `start-client.js`, legacy `concurrently` dev script,
   `babel-node` dependency, `express` and Mongoose 5 deps that lived in the root (not the new app).
   The new app's deps are managed in its own `package.json` if separate, or the root one if
   the new app is at root.
6. **Update `server.js` / remove it** — legacy entry point, no longer needed.
7. **Verify Vercel config** (`vercel.json` or inferred): Next.js app at root deploys cleanly.
8. **Final security audit:**
   - No hardcoded credentials in any file.
   - No `require()` on user-controlled input.
   - No plaintext password in any schema or response.
   - `creditCardInfo` field does not exist in any model.
   - CORS: `next.config.ts` has no wildcard allow-origin.
9. **Update root README** (or create one) with: setup instructions, env vars, dev workflow,
   deploy target (Vercel + Mongo Atlas).
10. **Tag release** `v2.0.0-rc1` on `integration/v2`.

---

## Acceptance criteria

- [ ] `grep -r "_legacy" .` → zero results (excluding this plan file and git history).
- [ ] `ls legacy/` → directory does not exist.
- [ ] `npm run typecheck` → 0 errors.
- [ ] `npm run lint` → 0 errors.
- [ ] `npm run test` → all Vitest tests green.
- [ ] `npm run test:e2e` → full Playwright critical-path green:
  - [ ] Login.
  - [ ] Create product with image upload.
  - [ ] Build / reorder category tree.
  - [ ] Create order with a transport and payment method.
  - [ ] Apply a coupon discount to an order.
  - [ ] View statistics charts.
  - [ ] Update general settings (VAT %).
- [ ] `vercel build` (or `npm run build`) completes with 0 errors.
- [ ] Security audit checklist above: all items green.
- [ ] No reference to `express`, `mongoose@5`, `babel-node`, `create-react-app`, `react-scripts`
  in the final `package.json` (root or app).

---

## Verify commands

```bash
# Check for proxy references
grep -r "_legacy" . --include="*.ts" --include="*.tsx" --include="*.js"

# Full suite
npm run typecheck
npm run lint
npm run test
npm run test:e2e

# Production build
npm run build
```

---

## Shared-file changes needed (report to leader at merge)

None — this is the terminal phase. All shared files are already finalized.

---

## Done = all acceptance criteria checked + worker rules 1-7 satisfied.

---

## Post-cutover checklist (for the human, not the agent)

- [ ] Set `MONGODB_URI` + `AUTH_SECRET` in Vercel environment variables.
- [ ] Run `scripts/seed-admin.ts` against production DB to create the first admin account.
- [ ] Run `scripts/hash-passwords.ts` + `scripts/unset-card-data.ts` if any real data was imported.
- [ ] Run `scripts/migrate-categories.ts` if real category data was imported.
- [ ] Run `scripts/migrate-images.ts` after confirming `BLOB_READ_WRITE_TOKEN` is set.
- [ ] Archive the old mLab connection string and delete it from all local `.env` files.
