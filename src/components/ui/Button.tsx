"use client";

import React from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/format";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "outline" | "ghost" | "danger";
  size?: "sm" | "md" | "lg" | "icon";
  loading?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "primary", size = "md", loading, disabled, children, ...props }, ref) => {
    const variants = {
      primary:
        "bg-[#2563EB] text-white hover:bg-[#1D4ED8] shadow-xs border border-[#2563EB] disabled:opacity-60",
      secondary:
        "bg-blue-50 text-[#2563EB] hover:bg-blue-100 border border-blue-200 disabled:opacity-60",
      outline:
        "bg-white text-slate-800 hover:bg-slate-50 border border-slate-200 shadow-2xs disabled:opacity-60",
      ghost: "bg-transparent text-slate-700 hover:bg-slate-100 border border-transparent",
      danger:
        "bg-white text-red-600 hover:bg-red-50 border border-red-200 disabled:opacity-60",
    };

    const sizes = {
      sm: "h-9 sm:h-8 px-3 text-xs rounded-lg gap-1.5",
      md: "h-10.5 sm:h-9.5 px-4 text-sm rounded-lg gap-2",
      lg: "h-11 px-5 text-sm rounded-xl gap-2",
      icon: "h-10 w-10 sm:h-9 sm:w-9 rounded-lg justify-center",
    };

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={cn(
          "inline-flex items-center justify-center font-medium transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap touch-manipulation focus:outline-none focus:ring-2 focus:ring-blue-500/30",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      >
        {loading && <Loader2 className="h-4 w-4 animate-spin" />}
        {children}
      </button>
    );
  }
);
Button.displayName = "Button";
