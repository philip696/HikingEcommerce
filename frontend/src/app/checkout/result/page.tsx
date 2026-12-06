import type { Metadata } from "next";
import { Suspense } from "react";

import { ResultView } from "./result-view";

export const metadata: Metadata = { title: "Order result" };

export default function CheckoutResultPage() {
  return (
    <Suspense fallback={<div className="h-40 rounded-tile bg-surface" aria-busy="true" />}>
      <ResultView />
    </Suspense>
  );
}
