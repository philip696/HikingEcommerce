"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { ProductImage } from "@/components/product-image";
import { QuantityStepper } from "@/components/quantity-stepper";
import { useSession } from "@/components/session";
import { SignInPrompt } from "@/components/sign-in-prompt";
import { api, ApiError } from "@/lib/api";
import { startCheckout } from "@/lib/checkout-store";
import { formatPrice } from "@/lib/format";
import type { Cart, CartLine } from "@/lib/types";

type LoadState = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready" };

export function CartView() {
  const { ready, user, cart, setCart, refreshCart } = useSession();
  const router = useRouter();
  const [load, setLoad] = useState<LoadState>({ kind: "loading" });
  const [lineError, setLineError] = useState<{ productID: string; message: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const starting = useRef(false);

  async function loadCart() {
    setLoad({ kind: "loading" });
    try {
      setCart(await api.getCart());
      setLoad({ kind: "ready" });
    } catch (error) {
      setLoad({ kind: "error", message: error instanceof ApiError ? error.message : "Could not load your cart." });
    }
  }

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    api
      .getCart()
      .then((next) => {
        if (cancelled) return;
        setCart(next);
        setLoad({ kind: "ready" });
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setLoad({ kind: "error", message: error instanceof ApiError ? error.message : "Could not load your cart." });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user, setCart]);

  async function change(productID: string, action: () => Promise<Cart>) {
    setBusy(productID);
    setLineError(null);
    try {
      setCart(await action());
    } catch (error) {
      setLineError({ productID, message: error instanceof ApiError ? error.message : "Could not update the cart. Try again." });
      await refreshCart();
    } finally {
      setBusy(null);
    }
  }

  if (!ready) return null;
  if (!user) {
    return <SignInPrompt heading="Your cart" text="Sign in to see your cart and check out." next="/cart" />;
  }
  if (load.kind === "error") {
    return (
      <div className="flex max-w-lg flex-col items-start gap-4">
        <h1 className="text-3xl">Your cart</h1>
        <p role="alert">{load.message}</p>
        <button type="button" className="btn btn-primary" onClick={loadCart}>
          Retry
        </button>
      </div>
    );
  }
  if (load.kind === "loading" || !cart) {
    return (
      <div aria-busy="true" className="flex flex-col gap-6">
        <h1 className="text-3xl">Your cart</h1>
        <div className="h-40 rounded-tile bg-surface" />
      </div>
    );
  }
  if (cart.lines.length === 0) {
    return (
      <div className="flex max-w-lg flex-col items-start gap-4">
        <h1 className="text-3xl">Your cart is empty</h1>
        <p className="text-muted">Find a pack, a pair of boots or a stove to start.</p>
        <Link href="/search" className="btn btn-primary">
          Shop all gear
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl">Your cart</h1>
      <div className="grid items-start gap-8 lg:grid-cols-[1fr_22rem]">
        <ul className="flex flex-col rounded-tile bg-surface px-5" aria-label="Cart items">
          {cart.lines.map((line) => (
            <CartRow
              key={line.productID}
              line={line}
              busy={busy === line.productID}
              error={lineError?.productID === line.productID ? lineError.message : null}
              onQuantity={(quantity) => change(line.productID, () => api.updateCartLine(line.productID, quantity))}
              onRemove={() => change(line.productID, () => api.removeCartLine(line.productID))}
            />
          ))}
        </ul>

        <section aria-labelledby="summary-heading" className="flex flex-col gap-4 rounded-tile bg-surface p-5 lg:sticky lg:top-6">
          <h2 id="summary-heading" className="text-xl">
            Summary
          </h2>
          <dl className="flex flex-col gap-2">
            <div className="flex justify-between text-muted">
              <dt>Items</dt>
              <dd className="tabular">{cart.itemCount}</dd>
            </div>
            <div className="flex justify-between border-t border-hairline pt-3 text-lg font-semibold">
              <dt>Total</dt>
              <dd className="tabular">{formatPrice(cart.totalCents)}</dd>
            </div>
          </dl>
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={!cart.canCheckout || busy !== null}
            aria-describedby={cart.canCheckout ? undefined : "checkout-blocked"}
            onClick={() => {
              // A double click must not start two checkouts.
              if (starting.current) return;
              starting.current = true;
              startCheckout(cart);
              router.push("/checkout");
            }}
          >
            Checkout
          </button>
          {!cart.canCheckout && (
            <p id="checkout-blocked" className="text-sm text-muted">
              Fix the items marked in your cart to check out.
            </p>
          )}
          <p className="text-sm text-muted">Payment is simulated. No card is charged.</p>
        </section>
      </div>
    </div>
  );
}

type RowProps = {
  line: CartLine;
  busy: boolean;
  error: string | null;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
};

function CartRow({ line, busy, error, onQuantity, onRemove }: RowProps) {
  const [draft, setDraft] = useState(line.quantity);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [synced, setSynced] = useState(line.quantity);
  if (synced !== line.quantity) {
    // The server changed the quantity (merge, refresh): show its value.
    setSynced(line.quantity);
    setDraft(line.quantity);
  }

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const unavailable = line.issue === "unavailable";
  const stepperId = `qty-${line.productID}`;

  return (
    <li className="flex gap-4 border-b border-hairline py-5 last:border-b-0">
      <ProductImage src={line.image} alt="" id={line.productID} category={line.category} className="size-20 shrink-0 sm:size-24" />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            {line.brandName && <p className="text-sm text-muted">{line.brandName}</p>}
            {unavailable ? (
              <p className="font-semibold">{line.name}</p>
            ) : (
              <Link href={`/products/${encodeURIComponent(line.productID)}`} className="font-semibold hover:underline hover:underline-offset-4">
                {line.name}
              </Link>
            )}
            <p className="tabular text-sm text-muted">{formatPrice(line.unitPriceCents)} each</p>
          </div>
          <p className="tabular font-semibold">{formatPrice(line.lineTotalCents)}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {!unavailable && (
            <QuantityStepper
              id={stepperId}
              label="Quantity"
              value={draft}
              max={Math.max(line.stock, line.quantity)}
              disabled={busy}
              onChange={(next) => {
                setDraft(next);
                if (timer.current) clearTimeout(timer.current);
                timer.current = setTimeout(() => {
                  if (next !== line.quantity) onQuantity(next);
                }, 350);
              }}
            />
          )}
          <button type="button" className="btn btn-quiet" onClick={onRemove} disabled={busy}>
            Remove
          </button>
        </div>
        {line.issue === "over-stock" && (
          <p className="text-sm font-semibold text-copper-text" role="status">
            {line.stock === 0
              ? "This product is out of stock. Remove it to check out."
              : `Only ${line.stock} in stock. Lower the quantity to check out.`}
          </p>
        )}
        {unavailable && (
          <p className="text-sm font-semibold text-copper-text" role="status">
            This product is no longer sold. Remove it to check out.
          </p>
        )}
        {error && (
          <p className="text-sm font-semibold" role="alert">
            {error}
          </p>
        )}
      </div>
    </li>
  );
}
