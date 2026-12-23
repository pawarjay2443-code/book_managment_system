import React from "react";
import { cn } from "@/lib/format";

export type BadgeTone = "blue" | "slate" | "green" | "amber" | "red";

export function Badge({
  tone = "slate",
  className,
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  const tones: Record<BadgeTone, string> = {
    blue: "bg-blue-50 text-[#2563EB] border-blue-200",
    slate: "bg-slate-100 text-slate-700 border-slate-200",
    green: "bg-emerald-50 text-emerald-700 border-emerald-200",
    amber: "bg-amber-50 text-amber-700 border-amber-200",
    red: "bg-red-50 text-red-700 border-red-200",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 text-[11px] font-medium rounded-full border whitespace-nowrap",
        tones[tone],
        className
      )}
    >
      {children}
    </span>
  );
}

export function paymentStatusBadge(status: string) {
  switch (status) {
    case "paid":
      return <Badge tone="green">Paid</Badge>;
    case "partial":
      return <Badge tone="amber">Partial</Badge>;
    case "unpaid":
    case "pending":
      return <Badge tone="red">{status === "pending" ? "Pending" : "Unpaid"}</Badge>;
    default:
      return <Badge tone="slate">{status}</Badge>;
  }
}

export function docStatusBadge(status: string) {
  switch (status) {
    case "confirmed":
    case "verified":
      return <Badge tone="blue">{status === "verified" ? "Verified" : "Confirmed"}</Badge>;
    case "draft":
    case "pending":
      return <Badge tone="amber">{status === "pending" ? "Pending" : "Draft"}</Badge>;
    case "cancelled":
    case "rejected":
      return <Badge tone="red">{status === "rejected" ? "Rejected" : "Cancelled"}</Badge>;
    default:
      return <Badge tone="slate">{status}</Badge>;
  }
}
