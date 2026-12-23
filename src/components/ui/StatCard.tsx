import React from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/format";

export function StatCard({
  label,
  value,
  subtext,
  icon: Icon,
  highlight = false,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  icon: LucideIcon;
  highlight?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border p-4 transition-shadow hover:shadow-sm",
        highlight
          ? "bg-[#2563EB] text-white border-[#2563EB]"
          : "bg-white text-slate-900 border-slate-200"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={cn(
              "text-xs font-medium truncate",
              highlight ? "text-blue-100" : "text-slate-500"
            )}
          >
            {label}
          </p>
          <p
            className={cn(
              "text-xl font-bold tracking-tight mt-1.5 tabular-nums truncate",
              highlight ? "text-white" : "text-slate-900"
            )}
          >
            {value}
          </p>
          {subtext && (
            <p
              className={cn(
                "text-[11px] mt-1 truncate",
                highlight ? "text-blue-100" : "text-slate-500"
              )}
            >
              {subtext}
            </p>
          )}
        </div>
        <div
          className={cn(
            "h-9 w-9 rounded-lg flex items-center justify-center shrink-0",
            highlight ? "bg-white/15 text-white" : "bg-blue-50 text-[#2563EB]"
          )}
        >
          <Icon className="h-4.5 w-4.5" />
        </div>
      </div>
    </div>
  );
}
