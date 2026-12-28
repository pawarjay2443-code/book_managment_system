import React from "react";
import { redirect } from "next/navigation";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { LanguageProvider } from "@/lib/i18n/LanguageContext";
import type { AppLocale } from "@/lib/i18n/types";
import { PublicationProvider } from "@/lib/settings/PublicationContext";
import { AppShell } from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function ErpLayout({ children }: { children: React.ReactNode }) {
  if (!isSupabaseConfigured()) {
    redirect("/login");
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [{ data: profile }, { data: settings }] = await Promise.all([
    supabase
      .from("profiles")
      .select("full_name, email, role, preferred_language, language_selected")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("publication_settings")
      .select("publication_name, logo_url")
      .eq("owner_id", user.id)
      .maybeSingle(),
  ]);

  const initialLocale: AppLocale = profile?.preferred_language === "mr" ? "mr" : "en";
  const initialSelected: boolean =
    typeof profile?.language_selected === "boolean" ? profile.language_selected : true;

  return (
    <LanguageProvider
      initialLocale={initialLocale}
      initialSelected={initialSelected}
      userId={user.id}
    >
      <PublicationProvider
        initialName={settings?.publication_name || "Book Management System"}
        initialLogoUrl={settings?.logo_url || null}
      >
        <AppShell
          userEmail={profile?.email || user.email || ""}
          userName={profile?.full_name || user.email?.split("@")[0] || "Admin"}
          userRole={profile?.role || "admin"}
        >
          {children}
        </AppShell>
      </PublicationProvider>
    </LanguageProvider>
  );
}
