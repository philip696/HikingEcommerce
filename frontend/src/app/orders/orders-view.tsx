"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useSession } from "@/components/session";
import { SignInPrompt } from "@/components/sign-in-prompt";
import { api, ApiError } from "@/lib/api";
import { formatDate, formatPrice } from "@/lib/format";
import type { OrderGroup, OrderLine } from "@/lib/types";

type State = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; checkouts: OrderGroup[] };

const STATUS_TEXT: Record<OrderLine["status"], string> = {
  CONFIRMED: "Confirmed",
  FAILED: "Not ordered",
  REJECTED: "Not ordered",
  PENDING: "Processing",
};

export function OrdersView() {
  const { ready, user } = useSession();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    api
      .listMyOrders()
      .then(({ checkouts }) => !cancelled && setState({ kind: "ready", checkouts }))
      .catch((error: unknown) => {
        if (!cancelled) setState({ kind: "error", message: error instanceof ApiError ? error.message : "Could not load your orders." });
      });
    return () => {
      cancelled = true;
    };
  }, [user, attempt]);

  if (!ready) return null;
  if (!user) return <SignInPrompt heading="My orders" text="Sign in to see the orders you have placed." next="/orders" />;

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <h1 className="text-3xl">My orders</h1>
      {state.kind === "loading" && <div className="h-40 rounded-tile bg-surface" aria-busy="true" />}
      {state.kind === "error" && (
        <div className="flex flex-col items-start gap-4">
          <p role="alert">{state.message}</p>
          <button type="button" className="btn btn-primary" onClick={() => { setState({ kind: "loading" }); setAttempt((n) => n + 1); }}>
            Retry
          </button>
        </div>
      )}
      {state.kind === "ready" && state.checkouts.length === 0 && (
        <div className="flex flex-col items-start gap-4">
          <p className="text-muted">You have not placed an order yet.</p>
          <Link href="/search" className="btn btn-primary">Shop all gear</Link>
        </div>
      )}
      {state.kind === "ready" &&
        state.checkouts.map((group) => (
          <section key={group.checkoutId} aria-labelledby={`order-${group.checkoutId}`} className="flex flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <h2 id={`order-${group.checkoutId}`} className="font-sans text-lg font-semibold tracking-[-0.01em]">
                Order <span className="tabular">{group.checkoutId}</span>
              </h2>
              <p className="text-sm text-muted">{formatDate(group.createdAt)}</p>
            </div>
            <ul className="flex flex-col rounded-tile bg-surface px-5">
              {group.lines.map((line) => (
                <li key={line.orderId} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 border-b border-hairline py-4 last:border-b-0">
                  <div className="min-w-0">
                    <Link href={`/products/${encodeURIComponent(line.productID)}`} className="font-semibold hover:underline hover:underline-offset-4">
                      {line.name}
                    </Link>
                    <p className="tabular text-sm text-muted">
                      {line.quantity} × {formatPrice(line.unitPriceCents)}
                    </p>
                    {line.status !== "CONFIRMED" && line.reason && (
                      <p className="text-sm text-muted">{line.reason}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="tabular font-semibold">{formatPrice(line.lineTotalCents)}</p>
                    <p className={`text-sm font-semibold ${line.status === "CONFIRMED" ? "text-ink" : "text-muted"}`}>
                      {STATUS_TEXT[line.status]}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="flex justify-between font-semibold">
              <span>Total paid</span>
              <span className="tabular">{formatPrice(group.totalCents)}</span>
            </p>
          </section>
        ))}
    </div>
  );
}
