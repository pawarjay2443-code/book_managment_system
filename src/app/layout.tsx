import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Lalit Publication – Book Management & Billing ERP",
  description:
    "Complete book publishing management, GST-ready billing, inventory, author royalty, and accounting ERP for Lalit Publication.",
};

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
