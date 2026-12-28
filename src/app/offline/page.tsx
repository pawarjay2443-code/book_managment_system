"use client";

import React from "react";
import { WifiOff, RefreshCw, BookOpen } from "lucide-react";

export default function OfflinePage() {
  return (
    <div className="min-h-dvh bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-sm p-6 sm:p-8 text-center">
        <div className="inline-flex items-center gap-2 mb-6">
          <div className="h-9 w-9 rounded-lg bg-[#2563EB] text-white flex items-center justify-center">
            <BookOpen className="h-5 w-5" />
          </div>
          <span className="text-sm font-bold text-slate-900">Book Management System</span>
        </div>

        <div className="h-14 w-14 rounded-2xl bg-blue-50 text-[#2563EB] border border-blue-100 flex items-center justify-center mx-auto mb-4">
          <WifiOff className="h-7 w-7" />
        </div>

        <h1 className="text-xl font-bold text-slate-900">You&apos;re currently offline</h1>
        <p className="text-sm text-slate-500 mt-2 leading-relaxed">
          Please check your internet connection and try again. For your security, bills,
          customer data, and account records are only loaded live when you are connected.
        </p>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 w-full h-11 px-5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer touch-manipulation"
        >
          <RefreshCw className="h-4 w-4" />
          Retry Connection
        </button>
      </div>
    </div>
  );
}
