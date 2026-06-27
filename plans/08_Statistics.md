# Phase 8 — Statistics

**Status:** PLANNED  
**Wave:** F (parallel with P7 — disjoint files)  
**Branch:** `feat/p8-stats`  
**Depends on:** P6 (orders, products, users models must exist on `integration/v2`)

---

## Objective

Port the legacy statistics aggregation endpoint and replace the chart.js 2 frontend
with Recharts. Validate output parity against the legacy snapshot.

This is the smallest phase — aggregation pipelines stay close to the legacy logic;
the main work is the TypeScript types, the route handler structure, and the UI rebuild.

---

## New files to create

```
schemas/stats.ts                          # Zod: StatsType enum, StatsResponse
services/stats.ts                         # getStats(type, days) — MongoDB aggregation
app/api/stats/[type]/route.ts             # GET ?days=N
app/(dashboard)/statistics/page.tsx       # charts (Recharts line chart per resource type)
test/api/stats.test.ts
test/services/stats.test.ts               # aggregation output parity vs legacy snapshot
scripts/snapshot-legacy-stats.ts          # one-time: call legacy endpoint, save to
                                          #   scripts/legacy-stats-snapshot.json for parity test
```

---

## Out of scope

- Real-time stats, WebSocket, or streaming.
- Revenue statistics (requires discount integration — note as future work).
- Any chart type other than line (bar/pie is future work).

---

## Reuse from legacy

- `server/controllers/stats.js` → aggregation pipelines. Port the working part; drop the
  commented-out pipeline experiments. Three resource types:
  - `Products`: groups by `date` field, counts documents per day.
  - `Users`: groups by `dateRegistration`, counts per day.
  - `Orders`: groups by `dateCreated`, counts per day.
  All return `{ items: [{ _id: {year,month,day}, count }], ok: 1 }`.
- `client/src/views/Statistics/` → screen layout; replace `chart.js 2` with Recharts.

---

## Implementation notes

### services/stats.ts

```typescript
export type StatsType = 'Products' | 'Users' | 'Orders';

export async function getStats(type: StatsType, days: number) {
  const cutoff = new Date(Date.now() - days * 86_400_000);
  const { model, dateField } = {
    Products: { model: Product, dateField: 'date' },
    Users:    { model: User,    dateField: 'dateRegistration' },
    Orders:   { model: Order,   dateField: 'dateCreated' },
  }[type];

  return model.aggregate([
    { $match: { [dateField]: { $gte: cutoff } } },
    { $group: {
        _id: {
          year:  { $year:  `$${dateField}` },
          month: { $month: `$${dateField}` },
          day:   { $dayOfMonth: `$${dateField}` }
        },
        count: { $sum: 1 }
    }},
    { $sort: { '_id.year': 1, '_id.month': 1, '_id.day': 1 } }
  ]);
}
```

### Parity test

`scripts/snapshot-legacy-stats.ts` calls the live legacy endpoint for each type and 30/60/90 day
windows and saves to `scripts/legacy-stats-snapshot.json`. The Vitest test in
`test/services/stats.test.ts` seeds the same data into mongodb-memory-server and asserts
that the new aggregation produces matching output.

### Recharts UI

`app/(dashboard)/statistics/page.tsx`:
- TanStack Query hook `useStats(type, days)` calls `GET /api/stats/:type?days=N`.
- `<LineChart>` from Recharts with one series per metric.
- Day-selector buttons: 7 / 30 / 90 days.
- Three chart panels: Orders, Products, Users.

---

## Acceptance criteria

- [ ] `GET /api/stats/Orders?days=30` returns correctly grouped daily counts.
- [ ] `GET /api/stats/Products?days=30` + `Users?days=30` return correctly grouped counts.
- [ ] Invalid type (e.g. `/api/stats/Invoices`) → 400.
- [ ] `days` param defaults to 30 if not provided.
- [ ] Aggregation parity test vs `scripts/legacy-stats-snapshot.json` passes.
- [ ] Statistics screen renders three Recharts line charts without errors.
- [ ] Legacy proxy route for `/api/stats` is **removed**.
- [ ] `tsc --noEmit` → 0 errors.
- [ ] `npm run lint` → 0 errors.
- [ ] `npm run test` → all stats tests green.

---

## Verify commands

```bash
npm run typecheck
npm run lint
npm run test -- test/api/stats test/services/stats
```

---

## Shared-file changes needed (report to leader at merge)

- `app/(dashboard)/nav.config.ts`: add "Statistiky" nav entry.
- `lib/rbac.ts`: add resource `'stats'` (read-only; admin + seller; carrier excluded).
- `package.json`: add `recharts`.

---

## Done = all acceptance criteria checked + worker rules 1-7 satisfied.
