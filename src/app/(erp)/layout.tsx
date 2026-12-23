import React from "react";
import { redirect } from "next/navigation";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";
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
    supabase.from("profiles").select("full_name, email, role").eq("id", user.id).maybeSingle(),
    supabase
      .from("publication_settings")
      .select("publication_name, logo_url")
      .eq("id", 1)
      .maybeSingle(),
  ]);

  return (
    <AppShell
      publicationName={settings?.publication_name || "Lalit Publication"}
      logoUrl={settings?.logo_url || null}
      userEmail={profile?.email || user.email || ""}
      userName={profile?.full_name || user.email?.split("@")[0] || "Admin"}
      userRole={profile?.role || "admin"}
    >
      {children}
    </AppShell>
  );
}
