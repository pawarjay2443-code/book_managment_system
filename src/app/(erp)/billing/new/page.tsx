"use client";

import React, { Suspense } from "react";
import { LoadingState } from "@/components/ui/Feedback";
import CreateBillForm from "@/components/billing/CreateBillForm";

export default function NewBillPage() {
  return (
    <Suspense fallback={<LoadingState label="Loading billing workspace..." />}>
      <CreateBillForm />
    </Suspense>
  );
}
