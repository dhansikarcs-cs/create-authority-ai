#!/usr/bin/env node
/**
 * Secret-safe Supabase connectivity check for AuthorityCheck.
 *
 * Prints the project host and the *type* of each configured key (never the key
 * value) and probes Auth + REST to confirm the keys actually work.
 *
 * Usage: npm run check:supabase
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
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const env = { ...loadEnvFile(path.join(root, ".env.local")), ...process.env };

const url = (env.NEXT_PUBLIC_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const anonKey = (env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "").trim();
const serviceKey = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

function keyKind(value) {
  if (!value) return "MISSING";
  if (value.startsWith("sb_publishable_")) return "new publishable key";
  if (value.startsWith("sb_secret_")) return "new secret key";
  if (value.startsWith("eyJ")) return "legacy JWT";
  return "unrecognized";
}

let failures = 0;
const fail = (msg) => {
  failures += 1;
  console.log(`  ✖ ${msg}`);
};
const pass = (msg) => console.log(`  ✔ ${msg}`);

console.log("AuthorityCheck · Supabase connectivity\n");

// --- Configuration shape -------------------------------------------------
let host = "";
try {
  const parsed = new URL(url);
  host = parsed.host;
  if (parsed.protocol !== "https:") fail(`Project URL is not https (${parsed.protocol})`);
  else if (!/\.supabase\.co$/.test(parsed.host)) fail(`Project URL host is unusual: ${host}`);
  else pass(`Project URL host: ${host}`);
} catch {
  fail("NEXT_PUBLIC_SUPABASE_URL is missing or not a valid URL");
}

console.log(`    anon key:    ${keyKind(anonKey)}${anonKey ? ` (length ${anonKey.length})` : ""}`);
console.log(`    service key: ${keyKind(serviceKey)}${serviceKey ? ` (length ${serviceKey.length})` : ""}`);
if (!anonKey) fail("NEXT_PUBLIC_SUPABASE_ANON_KEY is not set");
if (!serviceKey) fail("SUPABASE_SERVICE_ROLE_KEY is not set");
if (serviceKey && serviceKey === anonKey) fail("Service key is identical to the anon key (wrong value)");

if (failures > 0) {
  console.log(`\nResult: FAILED (${failures} configuration problem(s)).`);
  process.exit(1);
}

// --- Network probes ------------------------------------------------------
async function probe(label, pathname, key, expect) {
  try {
    const res = await fetch(`${url}${pathname}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15000),
    });
    const body = await res.text();
    if (expect.includes(res.status)) {
      pass(`${label}: HTTP ${res.status}`);
      return { ok: true, status: res.status, body };
    }
    const hint = body.slice(0, 160).replace(/\s+/g, " ");
    fail(`${label}: HTTP ${res.status} (expected ${expect.join(" or ")}): ${hint}`);
    return { ok: false, status: res.status, body };
  } catch (error) {
    fail(`${label}: network error (${error instanceof Error ? error.message : "unknown"})`);
    return { ok: false, status: 0, body: "" };
  }
}

console.log("\nProbing...\n");
await probe("Auth health", "/auth/v1/health", anonKey, [200]);

// A publishable/anon key hitting a missing table returns 404 (PGRST205) when the
// key is valid, and 401 when the key is rejected.
await probe("Anon REST", "/rest/v1/__authoritycheck_probe__?select=*", anonKey, [404, 400]);

const admin = await probe("Service admin", "/auth/v1/admin/users?page=1&per_page=1", serviceKey, [200]);
if (admin.ok) {
  try {
    const parsed = JSON.parse(admin.body);
    const count = Array.isArray(parsed.users) ? parsed.users.length : "?";
    console.log(`    service role can list users (sample count: ${count})`);
  } catch {
    /* body shape is not critical */
  }
}

console.log(`\nResult: ${failures === 0 ? "OK — keys are valid." : `FAILED (${failures} problem(s)).`}`);
process.exit(failures === 0 ? 0 : 1);
