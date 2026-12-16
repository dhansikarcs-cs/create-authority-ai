#!/usr/bin/env node
/**
 * AuthorityCheck · beta allowlist manager (service role, server-side only).
 *
 * Adds an email to the invite-only beta allowlist so it can register.
 *
 * Usage:
 *   npm run allow -- you@example.com
 *   npm run allow -- you@example.com "founder"
 *   npm run allow -- --list
 *   npm run allow -- --remove you@example.com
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
const SVC = (env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

if (!URL || !SVC) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const headers = {
  apikey: SVC,
  Authorization: `Bearer ${SVC}`,
  "Content-Type": "application/json",
};

const args = process.argv.slice(2).filter((a) => a !== "--");

function usage() {
  console.log("Usage:");
  console.log("  npm run allow -- you@example.com [note]");
  console.log("  npm run allow -- --list");
  console.log("  npm run allow -- --remove you@example.com");
}

if (args.length === 0) {
  usage();
  process.exit(1);
}

async function main() {
  if (args[0] === "--list") {
    const res = await fetch(`${URL}/rest/v1/beta_allowlist?select=email,note,created_at&order=created_at.asc`, {
      headers,
    });
    const rows = await res.json();
    if (!res.ok) {
      console.error(`Could not read allowlist (HTTP ${res.status}):`, rows?.message ?? "");
      process.exit(1);
    }
    if (!Array.isArray(rows) || rows.length === 0) {
      console.log("Allowlist is empty. No one can sign up yet.");
      return;
    }
    console.log(`Allowlisted emails (${rows.length}):`);
    for (const row of rows) {
      console.log(`  ${row.email}${row.note ? `  · ${row.note}` : ""}`);
    }
    return;
  }

  if (args[0] === "--remove") {
    const email = (args[1] ?? "").trim().toLowerCase();
    if (!email) {
      usage();
      process.exit(1);
    }
    const res = await fetch(`${URL}/rest/v1/beta_allowlist?email=ilike.${encodeURIComponent(email)}`, {
      method: "DELETE",
      headers,
    });
    if (!res.ok) {
      console.error(`Could not remove ${email} (HTTP ${res.status})`);
      process.exit(1);
    }
    console.log(`Removed ${email} from the allowlist (if it was present).`);
    return;
  }

  const email = (args[0] ?? "").trim().toLowerCase();
  const note = (args[1] ?? "").trim();

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error(`"${email}" does not look like a valid email address.`);
    process.exit(1);
  }

  const res = await fetch(`${URL}/rest/v1/beta_allowlist?on_conflict=email`, {
    method: "POST",
    headers: { ...headers, Prefer: "resolution=merge-duplicates,return=representation" },
    body: JSON.stringify([{ email, note: note || null }]),
  });
  const body = await res.text();

  if (!res.ok) {
    console.error(`Could not add ${email} (HTTP ${res.status}): ${body.slice(0, 200)}`);
    process.exit(1);
  }

  console.log(`✔ ${email} can now register for the beta.`);
  console.log("  Send them to /register — they must use exactly this email.");
}

await main();
