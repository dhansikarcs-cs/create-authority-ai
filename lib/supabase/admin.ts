import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { supabaseServiceKey, supabaseUrl } from "./env";

/**
 * Privileged, server-only client. Bypasses RLS.
 *
 * NEVER import this from a Client Component, and never expose the key to the
 * browser. Use it only for trusted server operations such as allowlist checks,
 * audit writes and bootstrapping.
 */
export function createAdminClient() {
  return createSupabaseClient(supabaseUrl(), supabaseServiceKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
