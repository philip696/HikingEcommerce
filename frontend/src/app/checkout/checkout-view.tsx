"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";

import { useSession } from "@/components/session";
import { TrailProgress } from "@/components/trail-progress";
import { ApiError } from "@/lib/api";
import {
  pendingCheckout,
  saveResult,
  settle,
  startCheckout,
  type PendingCheckout,
} from "@/lib/checkout-store";
import { formatPrice } from "@/lib/format";

const noopSubscribe = () => () => {};

export function CheckoutView() {
  const router = useRouter();
  const { refreshCart } = useSession();
  const initial = useSyncExternalStore(noopSubscribe, pendingCheckout, () => null);
  const [checkout, setCheckout] = useState<PendingCheckout | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = checkout ?? initial;

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    settle(active)
      .then((result) => {
        if (cancelled) return;
        saveResult(result);
        // The result page clears the pending checkout once it has rendered.
        void refreshCart();
        router.replace(`/checkout/result?id=${encodeURIComponent(result.checkoutId)}`);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "The checkout request failed before the store answered.",
        );
      });
    return () => {
      cancelled = true;
    };
  }, [active, router, refreshCart]);

  if (!active) {
    return (
      <div className="flex max-w-lg flex-col items-start gap-4">
        <h1 className="text-3xl">Nothing to check out</h1>
        <p className="text-muted">Start checkout from your cart.</p>
        <Link href="/cart" className="btn btn-primary">
          Go to cart
        </Link>
      </div>
    );
  }

  const { bill } = active;
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-8">
      <h1 className="text-3xl">Your bill</h1>
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">Items being ordered</caption>
        <thead>
          <tr className="border-b border-hairline text-sm text-muted">
            <th scope="col" className="py-2 font-medium">Item</th>
            <th scope="col" className="py-2 text-right font-medium">Qty</th>
            <th scope="col" className="hidden py-2 text-right font-medium sm:table-cell">Unit price</th>
            <th scope="col" className="py-2 text-right font-medium">Total</th>
          </tr>
        </thead>
        <tbody>
          {bill.lines.map((line) => (
            <tr key={line.productID} className="border-b border-hairline">
              <td className="py-3 pr-3">
                <span className="block font-semibold">{line.name}</span>
                <span className="text-sm text-muted">{line.brandName}</span>
              </td>
              <td className="tabular py-3 text-right">{line.quantity}</td>
              <td className="tabular hidden py-3 text-right sm:table-cell">{formatPrice(line.unitPriceCents)}</td>
              <td className="tabular py-3 text-right font-semibold">{formatPrice(line.lineTotalCents)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colSpan={2} className="pt-4 text-lg sm:hidden">Total</th>
            <th scope="row" colSpan={3} className="hidden pt-4 text-lg sm:table-cell">Total</th>
            <td className="tabular pt-4 text-right text-lg font-semibold">{formatPrice(bill.totalCents)}</td>
          </tr>
        </tfoot>
      </table>

      {error ? (
        <div className="flex flex-col items-start gap-4 rounded-tile bg-surface p-5" role="alert">
          <h2 className="text-xl">Checkout did not finish</h2>
          <p>{error}</p>
          <p className="text-sm text-muted">
            Any item that was confirmed has left your cart and is in My orders. Retry sends the rest
            of your cart again.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setError(null);
                setCheckout(startCheckout(bill));
              }}
            >
              Retry
            </button>
            <Link href="/orders" className="btn btn-quiet">
              View my orders
            </Link>
          </div>
        </div>
      ) : (
        <TrailProgress key={active.startedAt} label="Processing payment" />
      )}
    </div>
  );
}
