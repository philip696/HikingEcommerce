// Holds the in-flight checkout between the cart (where it starts, on click)
// and the bill screen (which waits for it), and keeps finished results for the
// result screen.

import { api } from "./api";
import type { Cart, CheckoutResult } from "./types";

export const MIN_BILL_MS = 3500;
const RESULT_PREFIX = "switchback.checkout.";

export type PendingCheckout = {
  bill: Cart;
  startedAt: number;
  promise: Promise<CheckoutResult>;
};

let pending: PendingCheckout | null = null;

export function startCheckout(bill: Cart): PendingCheckout {
  const promise = api.checkout();
  // The bill screen handles the error; avoid an unhandled rejection meanwhile.
  promise.catch(() => undefined);
  pending = { bill, startedAt: Date.now(), promise };
  return pending;
}

export function pendingCheckout(): PendingCheckout | null {
  return pending;
}

export function clearPendingCheckout(): void {
  pending = null;
}

/** Resolves with the result once the call is done and the bill has shown for MIN_BILL_MS. */
export async function settle(checkout: PendingCheckout): Promise<CheckoutResult> {
  const wait = Math.max(0, checkout.startedAt + MIN_BILL_MS - Date.now());
  const [result] = await Promise.all([
    checkout.promise,
    new Promise((resolve) => setTimeout(resolve, wait)),
  ]);
  return result;
}

export function saveResult(result: CheckoutResult): void {
  try {
    window.sessionStorage.setItem(RESULT_PREFIX + result.checkoutId, JSON.stringify(result));
  } catch {
    // Private mode or full storage: the result page falls back to My orders data.
  }
}

export function loadResult(checkoutId: string): CheckoutResult | null {
  try {
    const raw = window.sessionStorage.getItem(RESULT_PREFIX + checkoutId);
    return raw ? (JSON.parse(raw) as CheckoutResult) : null;
  } catch {
    return null;
  }
}
