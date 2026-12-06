"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useSession } from "@/components/session";
import { SignInPrompt } from "@/components/sign-in-prompt";
import { api, ApiError } from "@/lib/api";
import { clearPendingCheckout, loadResult } from "@/lib/checkout-store";
import { formatPrice } from "@/lib/format";
import type { CheckoutLine, CheckoutResult, OrderGroup } from "@/lib/types";

type State =
  | { kind: "loading" }
  | { kind: "ready"; result: CheckoutResult }
  | { kind: "missing" }
  | { kind: "error"; message: string };

function fromOrders(group: OrderGroup): CheckoutResult {
  return {
    checkoutId: group.checkoutId,
    totalCents: group.totalCents,
    lines: group.lines.map((line) => ({
      orderId: line.orderId,
      productID: line.productID,
      name: line.name,
      brandName: "",
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
      // A line still PENDING was never confirmed, so it is not shown as a success.
      status: line.status === "PENDING" ? "FAILED" : line.status,
      reason: line.reason ?? (line.status === "PENDING" ? "Order could not be processed" : undefined),
    })),
  };
}

export function ResultView() {
  const id = useSearchParams().get("id") ?? "";
  const { ready, user } = useSession();
  const [state, setState] = useState<State>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    clearPendingCheckout();
  }, []);

  useEffect(() => {
    if (!ready || !user) return;
    const saved = id ? loadResult(id) : null;
    let cancelled = false;
    const resolve = saved
      ? Promise.resolve<State>({ kind: "ready", result: saved })
      : api.listMyOrders().then<State>(({ checkouts }) => {
          const group = checkouts.find((c) => c.checkoutId === id);
          return group ? { kind: "ready", result: fromOrders(group) } : { kind: "missing" };
        });
    resolve
      .then((next) => !cancelled && setState(next))
      .catch((error: unknown) => {
        if (!cancelled) {
          setState({ kind: "error", message: error instanceof ApiError ? error.message : "Could not load this order." });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [id, ready, user, attempt]);

  if (!ready) return null;
  if (!user) return <SignInPrompt heading="Order result" text="Sign in to see this order." next={`/checkout/result?id=${id}`} />;
  if (state.kind === "loading") return <div className="h-40 rounded-tile bg-surface" aria-busy="true" />;
  if (state.kind === "error") {
    return (
      <div className="flex max-w-lg flex-col items-start gap-4">
        <h1 className="text-3xl">Order result</h1>
        <p role="alert">{state.message}</p>
        <button type="button" className="btn btn-primary" onClick={() => { setState({ kind: "loading" }); setAttempt((n) => n + 1); }}>
          Retry
        </button>
      </div>
    );
  }
  if (state.kind === "missing") {
    return (
      <div className="flex max-w-lg flex-col items-start gap-4">
        <h1 className="text-3xl">We could not find that order</h1>
        <p className="text-muted">Check My orders for everything you have ordered.</p>
        <Link href="/orders" className="btn btn-primary">
          View my orders
        </Link>
      </div>
    );
  }
  return <Outcome result={state.result} />;
}

function Outcome({ result }: { result: CheckoutResult }) {
  const confirmed = result.lines.filter((line) => line.status === "CONFIRMED");
  const failed = result.lines.filter((line) => line.status !== "CONFIRMED");

  if (failed.length === 0) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl sm:text-4xl">Payment successful</h1>
          <p className="text-muted">
            Order reference <span className="tabular font-semibold text-ink">{result.checkoutId}</span>
          </p>
        </div>
        <LineList lines={confirmed} />
        <Total cents={result.totalCents} label="Total paid" />
        <div className="flex flex-wrap gap-3">
          <Link href="/orders" className="btn btn-primary">View my orders</Link>
          <Link href="/search" className="btn btn-quiet">Keep shopping</Link>
        </div>
      </div>
    );
  }

  if (confirmed.length === 0) {
    return (
      <div className="mx-auto flex max-w-2xl flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl sm:text-4xl">Your order did not go through</h1>
          <p className="text-muted">
            None of the items were ordered, so nothing was charged. They are still in your cart.
          </p>
        </div>
        <LineList lines={failed} />
        <div>
          <Link href="/cart" className="btn btn-primary">Back to cart</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl sm:text-4xl">Part of your order went through</h1>
        <p className="text-muted">
          Order reference <span className="tabular font-semibold text-ink">{result.checkoutId}</span>. The items that
          were not ordered are still in your cart.
        </p>
      </div>
      <section aria-labelledby="confirmed-heading" className="flex flex-col gap-3">
        <h2 id="confirmed-heading" className="text-xl">Confirmed</h2>
        <LineList lines={confirmed} />
        <Total cents={result.totalCents} label="Total paid" />
      </section>
      <section aria-labelledby="failed-heading" className="flex flex-col gap-3">
        <h2 id="failed-heading" className="text-xl">Not ordered</h2>
        <LineList lines={failed} />
      </section>
      <div>
        <Link href="/cart" className="btn btn-primary">Back to cart</Link>
      </div>
    </div>
  );
}

function LineList({ lines }: { lines: CheckoutLine[] }) {
  return (
    <ul className="flex flex-col rounded-tile bg-surface px-5">
      {lines.map((line) => (
        <li key={line.orderId} className="flex flex-wrap justify-between gap-x-4 gap-y-1 border-b border-hairline py-4 last:border-b-0">
          <div className="min-w-0">
            <p className="font-semibold">{line.name}</p>
            <p className="tabular text-sm text-muted">
              {line.quantity} × {formatPrice(line.unitPriceCents)}, order {line.orderId}
            </p>
            {line.status !== "CONFIRMED" && (
              <p className="mt-1 text-sm font-semibold text-copper-text">{line.reason ?? "Order could not be processed"}</p>
            )}
          </div>
          <p className={`tabular font-semibold ${line.status === "CONFIRMED" ? "" : "text-muted line-through"}`}>
            {formatPrice(line.unitPriceCents * line.quantity)}
          </p>
        </li>
      ))}
    </ul>
  );
}

function Total({ cents, label }: { cents: number; label: string }) {
  return (
    <p className="flex justify-between text-lg font-semibold">
      <span>{label}</span>
      <span className="tabular">{formatPrice(cents)}</span>
    </p>
  );
}
