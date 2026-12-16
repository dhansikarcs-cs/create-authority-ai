# AuthorityCheck — Milestone 1: Repository Inspection Report

Date: 2026-12-06
Scope: inspect the starter, get a clean working build, identify real defects, produce an implementation plan.
Status: **Baseline green. No product backend exists yet.**

---

## 1. Actions performed (evidence)

| Step | Command | Result |
| --- | --- | --- |
| Toolchain | `node --version` | v24.16.0 |
| Toolchain | `npm --version` | 11.13.0 (via `npm.cmd`; see §2.1) |
| Install | `npm.cmd install` | 338 packages, success |
| Types | `npm.cmd run typecheck` | pass, 0 errors |
| Lint | `npm.cmd run lint` | **failed**, fixed (see §2.2), now pass, 0 warnings |
| Build | `npm.cmd run build` | pass, 6 routes |
| Run | `npm.cmd run start -p 3100` | ready in 1.2s |
| Behaviour | POST `/api/demo/verify` ×5 | all 5 scenarios correct (see §3) |

---

## 2. Blocking defects found and fixed

### 2.1 `npm` is blocked by PowerShell execution policy
`npm.ps1` cannot load (execution policy is `Restricted`/`AllSigned`).
**Fix:** use `npm.cmd` (and `npx.cmd`). No system policy change required.
Documented in README so the whole team hits it once, not repeatedly.

### 2.2 ESLint configuration was fundamentally invalid
`eslint.config.mjs` did:
```js
import nextVitals from "eslint-config-next/core-web-vitals";
```
Two independent breakages:
1. `eslint-config-next@15.5` has no `exports` map, so the extensionless subpath cannot resolve under Node ESM
   → `ERR_MODULE_NOT_FOUND`.
2. Even with `.js`, `eslint-config-next@15.5` exports a **legacy** `{ extends: [...] }` object, not a flat-config
   array. Spreading it into `defineConfig([...])` is invalid for ESLint 9.

**Fix:** bridge the legacy config with `FlatCompat` from `@eslint/eslintrc` (official migration path), keeping
Next pinned at 15.5.29. Avoided a Next 16 major upgrade at this stage (breaking changes, deadline risk).
Also removed the anonymous default export in `postcss.config.mjs` (the only remaining warning).

---

## 3. Verified working behaviour (not claimed — observed)

```
valid      | 200 | ALLOW | AUTHORIZED              | v3
revoked    | 200 | BLOCK | AUTHORITY_REVOKED       | v3
expired    | 200 | BLOCK | AUTHORITY_EXPIRED       | v3
amount     | 200 | BLOCK | AMOUNT_EXCEEDED         | v3
delegation | 200 | BLOCK | DELEGATION_OUT_OF_SCOPE | v3
```

The landing page and `/dashboard` both render (200). The sandbox is genuinely functional and the demo is honest
about being simulated.

---

## 4. Critical security defects in the core engine (CONFIRMED)

These were reproduced by compiling the **real** `lib/authority/engine.ts` and calling it directly with adversarial
input. All of them violate architectural rule #3: *no action is allowed if authorization cannot be verified.*

| # | Input | Actual | Required | Class |
| --- | --- | --- | --- | --- |
| E1 | `prepare_payment`, **no `amount`**, policy cap 50,000 | `AUTHORIZED` | `DENY` | Cap bypass |
| E2 | `expiresAt = "not-a-date"` | `AUTHORIZED` | `DENY` | Fail-open |
| E3 | `expiresAt` missing/undefined | `AUTHORIZED` | `DENY` | Fail-open |
| E4 | Child policy with `delegatedActions: ["prepare_payment"]`, parent revoked and never granted payment | `AUTHORIZED` | `DENY` | Privilege escalation |

Root causes:
- **E2/E3:** `new Date(x).getTime() <= now` evaluates to `NaN <= now` → `false`, so expiry is skipped instead of denied.
  Invalid or absent timestamps must fail closed.
- **E1:** the amount ceiling is only applied when `typeof request.amount === "number"`. Money-moving actions must
  *require* an amount; absence is unverifiable, not unlimited.
- **E4:** the engine only inspects the single child policy it is handed. It never resolves the parent chain, so it
  cannot enforce (a) that delegated actions/resources are a subset of the parent's, (b) that the child's limit is
  `<=` the parent's, (c) that every ancestor is unexpired and unrevoked. All four are required for the product's
  core promise ("authority must survive the entire lifecycle").

Additional engine gap (design, not a crash):
- `agents.status` (`active|paused|revoked`) exists in the schema but the engine has no concept of agent status, so a
  revoked/paused agent is not blocked while its policy row is valid.
- The engine trusts a policy object supplied by the caller. Correct for a pure function, dangerous if any caller
  ever builds it from client input. Production must load policy server-side by `(workspace_id, agent_id)`.

---

## 5. Gap analysis: starter vs. the required v0.1

### What genuinely exists
- Landing page, dashboard preview, interactive sandbox.
- Deterministic engine (single-policy only) + demo policy factory.
- Simulated demo API, fail-closed when demo mode is off (404).
- A schema draft with tables + `enable row level security`.

### What is absent (the entire product backend)
| Area | Status |
| --- | --- |
| Supabase Auth (signup/login/session/middleware) | **None.** `@supabase/ssr` installed but unused |
| Protected dashboard routes | **None.** `/dashboard` is public and static |
| Workspace creation / isolation | **None** |
| Agents CRUD | **None** |
| Policies CRUD + versioning | **None** |
| Delegations (lineage, escalation prevention) | **None** |
| Persistent audit storage | **None** (`authority_decisions` never written) |
| Integration API + agent credentials | **None** |
| AI provider adapter (`lib/ai/`) | **Empty/absent** |
| shadcn/ui | **Not installed** (no `components.json`, no Radix, no `clsx`/`cva`) — brief assumes it |
| Tests (unit/integration/E2E) | **None**, no test runner |
| Rate limiting / abuse controls | **None** |

### Schema defects in `supabase/schema.sql`
- RLS is **enabled with zero policies** → default-deny. Nothing is readable by the anon/user client. Isolation is
  "safe" only because nothing works; membership-aware policies must be written and tested.
- No `policy_versions` table → "version history" is a mutable integer on one row, so prior versions are destroyed.
- No `agent_delegations` edge table → lineage cannot be reconstructed; only a self-referencing policy FK exists.
- No `api_keys` / agent credential table → the integration API cannot be authenticated.
- No composite FK tying a policy's `workspace_id` to its agent's `workspace_id` → a policy in workspace A can
  reference an agent in workspace B (cross-tenant integrity hole).
- No `updated_at`, no `user_id` index on `workspace_members` (RLS performance), no uniqueness rule for "one active
  policy per agent".
- `authority_decisions.agent_id` has no delete behaviour; no request payload / correlation id for lineage.

---

## 6. Implementation plan (milestones, each gated)

Each milestone ends with: `typecheck` + `lint` + `build` + the milestone's tests, all green, before the next starts.

- **M1 — Baseline (DONE):** inspect, install, fix lint, verify build + 5 scenarios, this report.
- **M2 — Auth & tenancy:** Supabase project, SSR client + middleware session refresh, signup/login/logout,
  protected route group, workspace bootstrap on signup, **membership-aware RLS + tests** (two-user isolation test).
- **M3 — Core data:** agents, policies with immutable `policy_versions`, `agent_delegations`, `api_keys`;
  composite tenant FKs; CRUD API + Zod; UI for agents and policies.
- **M4 — Deterministic engine v2:** fail-closed rewrite (E1–E4), agent-status check, ancestor-chain resolution,
  subset-of-parent enforcement, action-specific required fields; **table-driven unit tests for every deny code**.
- **M5 — Enforcement gateway + audit:** authenticated `/api/v1/verify` (agent API key → workspace-scoped), durable
  decision writes with lineage + policy version, fail-closed on any error, rate limiting.
- **M6 — AI agent:** provider adapter (Gemini behind an interface), structured action proposals validated by Zod,
  proposals routed through the gateway, human reauthorization flow. LLM never authorizes.
- **M7 — Audit centre + demo workflow:** searchable decisions UI and the scripted invoice scenario end-to-end
  (grant → delegate → revoke → blocked → audit explains).
- **M8 — Polish, security review, deploy:** empty/loading/error states, a11y, integration docs, Vercel + env, beta gate.

---

## 7. Decisions required before M2

1. **Supabase project** — create it now (free tier) and provide URL + anon key + service-role key (service role stays
   server-only), or should I build against a local `supabase start` stack first?
2. **Next version** — stay on 15.5.29 (recommended: stable, no migration risk) or upgrade to 16?.
3. **Beta gating** — invite-only allowlist table, or environment flag? This affects the signup flow in M2.
4. **AI provider** — confirm Gemini model id and whether to use a server-only key with a hard per-workspace quota.

---

## 8. Honest status

The starter is a **high-quality marketing page plus a working demo of one deterministic check**. It is roughly the
public face of the product, not the product backend. Nothing here is a fake button, but almost every dashboard
surface is still an empty state. The deadline of 2026-12-10 is achievable **only** if M2–M5 are scoped tightly and
M6 (AI) is treated as the last, smallest increment.
