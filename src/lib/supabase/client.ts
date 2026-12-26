"use client";

import { createBrowserClient } from "@supabase/ssr";
import { isSupabaseConfigured, requireSupabaseConfig } from "./config";

export { isSupabaseConfigured };

export function createClient() {
  const { url, anonKey } = requireSupabaseConfig();
  return createBrowserClient(url, anonKey);
}
