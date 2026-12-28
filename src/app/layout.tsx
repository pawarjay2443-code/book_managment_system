import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export async function generateMetadata(): Promise<Metadata> {
  let pubName = "Publication ERP";
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createServerSupabaseClient();
      const { data } = await supabase
        .from("publication_settings")
        .select("publication_name")
        .eq("id", 1)
        .maybeSingle();
      if (data?.publication_name) {
        pubName = data.publication_name;
      }
    } catch {
      // Unauthenticated or unmigrated context uses default title
    }
  }
  return {
    title: `${pubName} – Book Management & Billing ERP`,
    description: `Complete book publishing management, GST-ready billing, inventory, author royalty, and accounting ERP for ${pubName}.`,
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans antialiased bg-slate-50 text-slate-900 min-h-screen">
        {children}
        <Toaster
          position="top-right"
          richColors={false}
          toastOptions={{
            classNames: {
              toast:
                "bg-white text-slate-900 border border-slate-200 shadow-lg rounded-xl text-sm",
              success: "border-l-4 border-l-blue-600",
              error: "border-l-4 border-l-red-600",
            },
          }}
        />
      </body>
    </html>
  );
}
