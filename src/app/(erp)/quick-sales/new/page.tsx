"use client";

import React, { Suspense } from "react";
import { LoadingState } from "@/components/ui/Feedback";
import QuickSaleForm from "@/components/quick-sales/QuickSaleForm";

export default function NewQuickSalePage() {
  return (
    <Suspense fallback={<LoadingState label="Loading Quick Sale entry..." />}>
      <QuickSaleForm />
    </Suspense>
  );
}
