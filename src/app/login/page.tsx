import { LoginForm } from "@/components/auth/LoginForm";
import { isSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return <LoginForm serverConfigured={isSupabaseConfigured()} />;
}
