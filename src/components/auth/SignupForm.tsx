"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, ShieldCheck, AlertCircle, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/FormControls";

export function SignupForm({ serverConfigured }: { serverConfigured: boolean }) {
  const router = useRouter();
  const [publicationName, setPublicationName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsConfirmation, setNeedsConfirmation] = useState(false);

  const clientConfigured = isSupabaseConfigured();
  const configured = serverConfigured && clientConfigured;

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!configured) {
      setError("Supabase environment variables are not configured yet.");
      return;
    }
    if (!publicationName.trim()) {
      setError("Please enter your Publication Name.");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createClient();
      const { data, error: signUpError } = await supabase.auth.signUp({
        email: email.trim(),
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
          data: {
            full_name: fullName.trim() || publicationName.trim(),
            publication_name: publicationName.trim(),
          },
        },
      });

      if (signUpError) {
        setError(signUpError.message);
        return;
      }

      if (data.session) {
        toast.success("Account created! Welcome to Book Management System.");
        router.push("/dashboard");
        router.refresh();
      } else {
        setNeedsConfirmation(true);
        toast.success("Registration submitted! Please verify your email or log in.");
      }
    } catch {
      setError("Unable to create account. Please try again.");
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

      {/* Right form */}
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

          {needsConfirmation ? (
            <div className="text-center py-6 space-y-4">
              <div className="h-12 w-12 rounded-full bg-blue-50 text-[#2563EB] flex items-center justify-center mx-auto">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h2 className="text-xl font-bold text-slate-900">Account Created</h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                We have sent a verification link to{" "}
                <strong className="text-slate-900">{email}</strong>. Please verify your email
                address, then log in to access your workspace.
              </p>
              <Link href="/login">
                <Button className="w-full mt-2" size="lg">
                  Go to Login
                </Button>
              </Link>
            </div>
          ) : (
            <>
              <div className="mb-6">
                <h2 className="text-xl font-bold text-slate-900">Create your account</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Register your publication to start managing books, billing &amp; reports.
                </p>
              </div>

              {error && (
                <div className="mb-5 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <form onSubmit={handleSignup} className="space-y-4">
                <Input
                  label="Publication Name"
                  value={publicationName}
                  onChange={(e) => setPublicationName(e.target.value)}
                  placeholder="e.g. ABC Publication"
                  required
                />
                <Input
                  label="Full Name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your name"
                  required
                />
                <Input
                  label="Email Address"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />
                <Input
                  label="Password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  autoComplete="new-password"
                  required
                />
                <Input
                  label="Confirm Password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                  required
                />

                <Button type="submit" className="w-full" size="lg" loading={loading}>
                  Sign Up
                </Button>
              </form>

              <p className="mt-6 text-center text-xs text-slate-600">
                Already have an account?{" "}
                <Link href="/login" className="font-semibold text-[#2563EB] hover:underline">
                  Login
                </Link>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
