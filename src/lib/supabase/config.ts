export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

const PLACEHOLDER_MARKERS = [
  "your-project-ref",
  "your-supabase-anon",
  "placeholder",
];

function isValidUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function isPlaceholder(value: string): boolean {
  const lower = value.toLowerCase();
  return PLACEHOLDER_MARKERS.some((marker) => lower.includes(marker));
}

export function getSupabaseConfig(): SupabaseConfig | null {
  // Static dot notation is required so Next.js inlines NEXT_PUBLIC_* vars in client bundles.
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const anonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();

  if (!url || !anonKey) return null;
  if (isPlaceholder(url) || isPlaceholder(anonKey)) return null;
  if (!isValidUrl(url)) return null;

  return { url, anonKey };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig() !== null;
}

export function requireSupabaseConfig(): SupabaseConfig {
  const config = getSupabaseConfig();
  if (!config) {
    throw new Error(
      "Supabase environment variables are not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local and restart or rebuild the app."
    );
  }
  return config;
}
