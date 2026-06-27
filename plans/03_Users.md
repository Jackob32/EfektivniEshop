# Phase 3 — Users / Customers

**Status:** PLANNED  
**Wave:** C (parallel — disjoint files from P2 + P4)  
**Branch:** `feat/p3-users`  
**Depends on:** P1 (data-table, form, query layer patterns must exist on `integration/v2`), P0 (User model stub for auth must exist)

---

## Objective

Full user/customer CRUD for admin use. Staff accounts (admin/seller/carrier) and customer
records managed through one screen. Passwords are already hashed after P0's backfill scripts.
No plaintext password ever leaves the service layer.

---

## New files to create

```
models/user.ts                          # full User model (extends P0 stub)
models/address.ts                       # embedded Address sub-schema
models/comment.ts                       # standalone Comment model (shared with orders later)
schemas/user.ts                         # Zod: CreateUser, UpdateUser, UserResponse
                                        #   (UserResponse NEVER includes passwordHash)
schemas/address.ts
schemas/comment.ts
services/user.ts                        # listUsers, getUser, createUser,
                                        #   updateUser, deleteUser, changePassword
services/comment.ts                     # listComments, createComment, deleteComment
app/api/users/route.ts                  # GET (paginated) + POST
app/api/users/[id]/route.ts             # GET + PUT + DELETE
app/api/users/[id]/comments/route.ts    # GET + POST
app/api/users/[id]/password/route.ts    # PUT (admin-forced password reset)
app/(dashboard)/users/page.tsx          # user list (DataTable)
app/(dashboard)/users/new/page.tsx      # create form
app/(dashboard)/users/[id]/page.tsx     # edit form
test/api/users.test.ts
test/api/user-comments.test.ts
test/services/user.test.ts
```

---

## Out of scope

- User self-service login / profile. Admin manages users; Auth.js in P0 handles session auth.
- Basket / orders population (that's P6).
- Role-based visibility of user records (carrier sees nothing, seller sees nothing — only admin).

---

## Reuse from legacy

- `server/models/user.js` → field shapes (email, firstname, lastname, role enum, newsletter,
  dateRegistration, address, basket, orders). Drop `password` (replaced by `passwordHash` from P0),
  drop `creditCardInfo` (unset in P0 backfill).
- `server/models/address.js` → field shapes.
- `server/models/comment.js` → field shapes (user ref, text, subject). Fix the `author` field
  mismatch (the legacy controller writes `.author` but the schema has no such field — just use `user`).
- `server/controllers/user.js` → read for existing logic; rewrite with async/await + Zod.
- `client/src/views/Users/*` → screen structure for the UI.

---

## Implementation notes

### Security: never return passwordHash

```typescript
// services/user.ts — always .select('-passwordHash') on User queries
// schemas/user.ts — UserResponse type explicitly omits passwordHash
// test/api/users.test.ts — assert passwordHash not present in any response body
```

### createUser — password handling

```typescript
// services/user.ts: createUser
// If role is admin|seller|carrier, require password in input → hash with argon2.hash()
// If role is customer (data-only), password is optional — no auth needed
// Never accept raw password in UpdateUser — use the separate /password endpoint
```

### Role-based access

- Only `admin` can create/update/delete users with role `admin`.
- `seller` and `carrier` can only access their own user record (not list or edit others).
- `admin` can see and edit all.
- Enforce in `services/user.ts` via `can(role, action, 'users')` from `lib/rbac.ts`.

### Address as typed subdoc

```typescript
// models/address.ts: Mongoose sub-schema (not a standalone model)
// schemas/address.ts: Zod AddressSchema for validation
// Embedded in User.address (delivery address for customer) and re-used in Order (P6)
```

---

## Acceptance criteria

- [ ] `GET /api/users` returns paginated list with `passwordHash` absent from every record.
- [ ] `POST /api/users` with `role: 'admin'` and no password → 400.
- [ ] `POST /api/users` with valid data → user created, response has no `passwordHash`.
- [ ] `PUT /api/users/:id` cannot update `passwordHash` directly → 400 if attempted.
- [ ] `PUT /api/users/:id/password` with wrong current password (for non-admin) → 400.
- [ ] `DELETE /api/users/:id` of last admin → 400 (prevent lockout).
- [ ] Unauthenticated requests → 401. `seller`/`carrier` accessing other users → 403.
- [ ] Comments CRUD on `/api/users/:id/comments` works.
- [ ] Users + comments screens use `<DataTable>` / `<FieldInput>` patterns from P1.
- [ ] Legacy proxy route for `/api/users` and `/api/comments` is **removed**.
- [ ] `tsc --noEmit` → 0 errors.
- [ ] `npm run lint` → 0 errors.
- [ ] `npm run test` → all user tests green.

---

## Verify commands

```bash
npm run typecheck
npm run lint
npm run test -- test/api/users test/api/user-comments test/services/user
```

---

## Shared-file changes needed (report to leader at merge)

- `app/(dashboard)/nav.config.ts`: add "Zákazníci" (Users) nav entry.
- `lib/rbac.ts`: add resource `'users'` and `'comments'` with role permissions.

---

## Done = all acceptance criteria checked + worker rules 1-7 satisfied.
