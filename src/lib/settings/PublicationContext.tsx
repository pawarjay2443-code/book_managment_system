"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

interface PublicationContextValue {
  publicationName: string;
  logoUrl: string | null;
  updateBranding: (next: { publicationName?: string; logoUrl?: string | null }) => void;
  refreshBranding: () => Promise<void>;
}

const PublicationContext = createContext<PublicationContextValue>({
  publicationName: "",
  logoUrl: null,
  updateBranding: () => {},
  refreshBranding: async () => {},
});

export function PublicationProvider({
  initialName,
  initialLogoUrl,
  children,
}: {
  initialName: string;
  initialLogoUrl: string | null;
  children: React.ReactNode;
}) {
  const [publicationName, setPublicationName] = useState<string>(initialName);
  const [logoUrl, setLogoUrl] = useState<string | null>(initialLogoUrl);

  useEffect(() => {
    setPublicationName(initialName);
  }, [initialName]);

  useEffect(() => {
    setLogoUrl(initialLogoUrl);
  }, [initialLogoUrl]);

  useEffect(() => {
    if (typeof document !== "undefined" && publicationName.trim()) {
      document.title = `${publicationName} – Book Management & Billing ERP`;
    }
  }, [publicationName]);

  const updateBranding = useCallback(
    (next: { publicationName?: string; logoUrl?: string | null }) => {
      if (next.publicationName !== undefined) {
        setPublicationName(next.publicationName);
      }
      if (next.logoUrl !== undefined) {
        setLogoUrl(next.logoUrl);
      }
    },
    []
  );

  const refreshBranding = useCallback(async () => {
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from("publication_settings")
        .select("publication_name, logo_url")
        .eq("owner_id", user.id)
        .maybeSingle();

      if (data) {
        if (data.publication_name) setPublicationName(data.publication_name);
        setLogoUrl(data.logo_url ?? null);
      }
    } catch {
      // Preserve current state on transient fetch error
    }
  }, []);

  const value = useMemo<PublicationContextValue>(
    () => ({
      publicationName,
      logoUrl,
      updateBranding,
      refreshBranding,
    }),
    [publicationName, logoUrl, updateBranding, refreshBranding]
  );

  return <PublicationContext.Provider value={value}>{children}</PublicationContext.Provider>;
}

export function usePublication() {
  return useContext(PublicationContext);
}
