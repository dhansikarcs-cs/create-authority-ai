"use client";

import { createBrowserClient } from "@supabase/ssr";
import { supabaseAnonKey, supabaseUrl } from "./env";

/** Browser client. Only ever uses the public anon/publishable key. */
export function createClient() {
  return createBrowserClient(supabaseUrl(), supabaseAnonKey());
}
