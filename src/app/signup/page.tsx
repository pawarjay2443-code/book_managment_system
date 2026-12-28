import { SignupForm } from "@/components/auth/SignupForm";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default function SignupPage() {
  return <SignupForm serverConfigured={isSupabaseConfigured()} />;
}
