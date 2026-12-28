"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, ShieldCheck, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";

export function LoginForm({ serverConfigured }: { serverConfigured: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientConfigured = isSupabaseConfigured();
  const configured = serverConfigured && clientConfigured;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!configured) {
      setError(
        serverConfigured && !clientConfigured
          ? "Supabase variables were found on the server, but the client bundle is stale. Stop the server, run npm run build (or restart npm run dev), and reload."
          : "Supabase environment variables are not configured yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local and restart the server."
      );
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (authError) {
        setError(authError.message);
        return;
      }

      toast.success("Welcome back to Book Management System");
      router.push("/dashboard");
      router.refresh();
    } catch {
      setError("Unable to sign in. Please verify your network and credentials.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-slate-50 flex">
      {/* Left branding panel */}
      <div className="hidden lg:flex lg:w-[46%] bg-[#2563EB] text-white p-12 flex-col justify-between">
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center">
            <BookOpen className="h-6 w-6 text-white" />
          </div>
          <div>
            <p className="text-lg font-bold leading-tight">Book Management System</p>
            <p className="text-xs text-blue-100">Book Management &amp; Billing ERP</p>
          </div>
        </div>

        <div className="max-w-md space-y-5">
          <h1 className="text-3xl font-bold leading-tight tracking-tight">
            Professional publishing accounting, billing &amp; inventory in one place.
          </h1>
          <p className="text-sm text-blue-100 leading-relaxed">
            Manage master book records, generate GST-ready Vyapar-style invoices with dynamic
            UPI QR codes, automate stock &amp; MRP-based author royalties, and track true net
            profit with complete accuracy.
          </p>
          <div className="grid grid-cols-2 gap-3 pt-2">
            {[
              "Single Master Book Catalog",
              "Atomic Stock & Royalty Ledger",
              "A4 PDF Invoices & WhatsApp",
              "Profit & Loss Analytics",
            ].map((item) => (
              <div
                key={item}
                className="flex items-center gap-2 text-xs text-blue-50 bg-white/10 rounded-lg px-3 py-2.5 border border-white/15"
              >
                <ShieldCheck className="h-4 w-4 text-white shrink-0" />
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>

        <p className="text-xs text-blue-200">
          © {new Date().getFullYear()} Book Management System. Protected by Supabase Authentication &amp; RLS.
        </p>
      </div>

      {/* Right login form */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-5 sm:p-8">
          <div className="flex lg:hidden items-center gap-2.5 mb-6">
            <div className="h-10 w-10 rounded-xl bg-[#2563EB] text-white flex items-center justify-center">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold text-slate-900">Book Management System</p>
              <p className="text-xs text-slate-500">Management &amp; Billing ERP</p>
            </div>
          </div>

          <div className="mb-6">
            <h2 className="text-xl font-bold text-slate-900">Sign in to your account</h2>
            <p className="text-sm text-slate-500 mt-1">
              Enter your admin credentials to access the ERP dashboard.
            </p>
          </div>

          {!configured && (
            <div className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex items-start gap-2.5 text-xs text-amber-900">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Supabase Not Connected</p>
                <p className="mt-0.5 text-amber-800">
                  {serverConfigured && !clientConfigured ? (
                    <>
                      Server detected <code className="bg-amber-100 px-1 rounded">.env.local</code>,
                      but the client bundle needs a rebuild/restart. Run{" "}
                      <code className="bg-amber-100 px-1 rounded">npm run build</code> or restart{" "}
                      <code className="bg-amber-100 px-1 rounded">npm run dev</code>.
                    </>
                  ) : (
                    <>
                      Copy <code className="bg-amber-100 px-1 rounded">.env.example</code> to{" "}
                      <code className="bg-amber-100 px-1 rounded">.env.local</code>, add your Supabase
                      URL &amp; anon key, run <code className="bg-amber-100 px-1 rounded">supabase/schema.sql</code>,
                      and restart the server.
                    </>
                  )}
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="space-y-4">
            <Input
              label="Email Address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700">
                  Password <span className="text-red-500">*</span>
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-medium text-[#2563EB] hover:underline"
                >
                  Forgot password?
                </Link>
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                autoComplete="current-password"
                required
                className="w-full h-11 sm:h-9.5 px-3 text-base sm:text-sm text-slate-900 bg-white border border-slate-200 rounded-lg placeholder:text-slate-400 focus:outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-blue-500/15"
              />
            </div>

            <Button type="submit" className="w-full" size="lg" loading={loading}>
              Sign In
            </Button>
          </form>

          <p className="mt-6 text-center text-xs text-slate-500">
            Don&apos;t have an account?{" "}
            <Link href="/signup" className="font-semibold text-[#2563EB] hover:underline">
              Sign Up
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
