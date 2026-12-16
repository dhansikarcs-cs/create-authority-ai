#!/usr/bin/env node
/**
 * AuthorityCheck · schema + tenant-isolation verification.
 *
 * Creates two throwaway users (which triggers workspace bootstrap), then proves:
 *   - every expected table exists
 *   - anonymous requests see no workspace rows (RLS on)
 *   - user A can see only workspace A
 *   - user A cannot read, update or write into workspace B
 *   - api_keys.key_hash is unreadable by a normal user
 * Finally it deletes the throwaway users and their workspaces.
 *
 * Usage: npm run verify:schema
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function loadEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const rawLine of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[line.slice(0, eq).trim()] = value;
  }
  return out;
}

const env = { ...loadEnvFile(path.join(root, ".env.local")), ...process.env };
const URL = (env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const ANON = (env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
const SVC = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

if (!URL || !ANON || !SVC) {
  console.error("Missing Supabase configuration in .env.local");
  process.exit(1);
}

let pass = 0;
let fail = 0;
const ok = (m) => {
  pass += 1;
  console.log(`  ✔ ${m}`);
};
const bad = (m) => {
  fail += 1;
  console.log(`  ✖ ${m}`);
};

function svcHeaders(extra = {}) {
  return { apikey: SVC, Authorization: `Bearer ${SVC}`, ...extra };
}
function userHeaders(token, extra = {}) {
  return { apikey: ANON, Authorization: `Bearer ${token}`, ...extra };
}

async function req(pathname, { headers = {}, method = "GET", body } = {}) {
  const res = await fetch(`${URL}${pathname}`, {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* not json */
  }
  return { status: res.status, json, text };
}

const TABLES = [
  "profiles",
  "beta_allowlist",
  "workspaces",
  "workspace_members",
  "agents",
  "authority_policies",
  "authority_policy_versions",
  "agent_delegations",
  "api_keys",
  "authority_decisions",
];

async function createUser(email, password) {
  return req("/auth/v1/admin/users", {
    method: "POST",
    headers: svcHeaders(),
    body: { email, password, email_confirm: true, user_metadata: { full_name: "Verification Bot" } },
  });
}
async function signIn(email, password) {
  return req("/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: { apikey: ANON },
    body: { email, password },
  });
}
async function deleteUser(id) {
  return req(`/auth/v1/admin/users/${id}`, { method: "DELETE", headers: svcHeaders() });
}

const stamp = Date.now();
const accounts = [
  { email: `ac.verify.a.${stamp}@example.com`, password: `Verify-${stamp}-Aa!` },
  { email: `ac.verify.b.${stamp}@example.com`, password: `Verify-${stamp}-Aa!` },
];
const created = [];

try {
  console.log("AuthorityCheck · schema + isolation verification\n");

  console.log("Tables");
  for (const table of TABLES) {
    const res = await req(`/rest/v1/${table}?select=*&limit=1`, { headers: svcHeaders() });
    if (res.status === 200) ok(`${table} exists`);
    else bad(`${table} missing or inaccessible (HTTP ${res.status})`);
  }

  console.log("\nProvisioning two throwaway users (triggers workspace bootstrap)");
  for (const account of accounts) {
    const res = await createUser(account.email, account.password);
    if (res.status >= 200 && res.status < 300 && res.json?.id) {
      account.id = res.json.id;
      created.push(res.json.id);
      ok(`created ${account.email}`);
    } else {
      bad(`could not create ${account.email}: HTTP ${res.status} ${res.text.slice(0, 120)}`);
    }
  }

  for (const account of accounts) {
    if (!account.id) continue;
    const login = await signIn(account.email, account.password);
    if (login.json?.access_token) {
      account.token = login.json.access_token;
      ok(`signed in ${account.email}`);
    } else {
      bad(`sign-in failed for ${account.email}: HTTP ${login.status}`);
    }
  }

  const [a, b] = accounts;
  if (a?.token && b?.token) {
    // Trigger-created workspaces
    const wsA = await req(`/rest/v1/workspaces?select=id,name&created_by=eq.${a.id}`, { headers: svcHeaders() });
    const wsB = await req(`/rest/v1/workspaces?select=id,name&created_by=eq.${b.id}`, { headers: svcHeaders() });
    const idA = wsA.json?.[0]?.id;
    const idB = wsB.json?.[0]?.id;
    if (idA) ok("signup trigger created workspace for user A");
    else bad("no workspace created for user A");
    if (idB) ok("signup trigger created workspace for user B");
    else bad("no workspace created for user B");

    console.log("\nIsolation");
    if (idA && idB) {
      const anon = await req("/rest/v1/workspaces?select=id", { headers: { apikey: ANON } });
      if (anon.status === 200 && Array.isArray(anon.json) && anon.json.length === 0) {
        ok("anonymous request sees 0 workspaces (RLS enforcing)");
      } else {
        bad(`anonymous request leaked ${anon.json?.length ?? "?"} workspace(s) (HTTP ${anon.status})`);
      }

      const listA = await req("/rest/v1/workspaces?select=id", { headers: userHeaders(a.token) });
      const idsA = (listA.json ?? []).map((r) => r.id);
      if (idsA.length === 1 && idsA[0] === idA) ok("user A sees exactly its own workspace");
      else bad(`user A sees ${JSON.stringify(idsA)} (expected only ${idA})`);

      const peekB = await req(`/rest/v1/workspaces?id=eq.${idB}&select=id`, { headers: userHeaders(a.token) });
      if (peekB.status === 200 && Array.isArray(peekB.json) && peekB.json.length === 0) {
        ok("user A cannot read workspace B");
      } else {
        bad(`user A could read workspace B (HTTP ${peekB.status})`);
      }

      const updateB = await req(`/rest/v1/workspaces?id=eq.${idB}`, {
        method: "PATCH",
        headers: userHeaders(a.token, { Prefer: "return=representation" }),
        body: { name: "pwned-by-A" },
      });
      const changed = Array.isArray(updateB.json) ? updateB.json.length : 0;
      if (changed === 0) ok("user A cannot update workspace B");
      else bad(`user A modified workspace B (${changed} row(s))`);

      const insertIntoB = await req("/rest/v1/agents", {
        method: "POST",
        headers: userHeaders(a.token, { Prefer: "return=representation" }),
        body: { workspace_id: idB, external_id: "evil", display_name: "evil" },
      });
      if ([401, 403].includes(insertIntoB.status) || (Array.isArray(insertIntoB.json) && insertIntoB.json.length === 0)) {
        ok("user A cannot create an agent in workspace B");
      } else {
        bad(`user A inserted into workspace B (HTTP ${insertIntoB.status})`);
      }

      const insertIntoA = await req("/rest/v1/agents", {
        method: "POST",
        headers: userHeaders(a.token, { Prefer: "return=representation" }),
        body: { workspace_id: idA, external_id: "legit-agent", display_name: "Legit agent" },
      });
      if (insertIntoA.status === 201) ok("user A can create an agent in its own workspace");
      else bad(`user A could not create an agent in its own workspace (HTTP ${insertIntoA.status})`);

      const hashRead = await req("/rest/v1/api_keys?select=key_hash", { headers: userHeaders(a.token) });
      if ([401, 403].includes(hashRead.status)) ok("api_keys.key_hash is not readable by a user");
      else bad(`user A could read api_keys.key_hash (HTTP ${hashRead.status})`);

      const decisions = await req("/rest/v1/authority_decisions?select=id", { headers: userHeaders(a.token) });
      if (decisions.status === 200) ok("user A can read its own audit decisions view");
      else bad(`audit decisions not readable by member (HTTP ${decisions.status})`);
    }
  } else {
    bad("skipping isolation tests (users could not be created/signed in)");
  }
} catch (error) {
  bad(`unexpected error: ${error instanceof Error ? error.message : String(error)}`);
} finally {
  console.log("\nCleanup");
  for (const account of accounts) {
    if (!account.id) continue;
    const ws = await req(`/rest/v1/workspaces?select=id&created_by=eq.${account.id}`, { headers: svcHeaders() });
    for (const row of ws.json ?? []) {
      await req(`/rest/v1/workspaces?id=eq.${row.id}`, { method: "DELETE", headers: svcHeaders() });
    }
  }
  for (const id of created) {
    const res = await deleteUser(id);
    if (res.status < 300) ok(`deleted throwaway user ${id.slice(0, 8)}…`);
    else bad(`could not delete user ${id.slice(0, 8)}… (HTTP ${res.status})`);
  }
  console.log(`\nResult: ${fail === 0 ? `PASS (${pass} checks)` : `FAIL (${fail} failed, ${pass} passed)`}`);
  process.exit(fail === 0 ? 0 : 1);
}
