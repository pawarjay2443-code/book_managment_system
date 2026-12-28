import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/supabase/server";
import { PwaManager } from "@/components/pwa/PwaManager";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const viewport: Viewport = {
  themeColor: "#2563EB",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
  let pubName = "Book Management System";
  if (isSupabaseConfigured()) {
    try {
      const supabase = await createServerSupabaseClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (user) {
        const { data } = await supabase
          .from("publication_settings")
          .select("publication_name")
          .eq("owner_id", user.id)
          .maybeSingle();
        if (data?.publication_name) {
          pubName = data.publication_name;
        }
      }
    } catch {
      // Unauthenticated or unmigrated context uses default title
    }
  }
  return {
    title: `${pubName} – Book Management & Billing ERP`,
    description: `Complete book publishing management, GST-ready billing, inventory, author royalty, and accounting ERP for ${pubName}.`,
    applicationName: "Book Management System",
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      title: "Book Manager",
      statusBarStyle: "default",
    },
    formatDetection: {
      telephone: false,
    },
    icons: {
      icon: [
        { url: "/icons/icon-192x192.png", sizes: "192x192", type: "image/png" },
        { url: "/icons/icon-512x512.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="font-sans antialiased bg-slate-50 text-slate-900 min-h-dvh">
        {children}
        <PwaManager />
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
