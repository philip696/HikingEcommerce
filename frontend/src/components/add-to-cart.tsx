"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { api, ApiError } from "@/lib/api";

import { QuantityStepper } from "./quantity-stepper";
import { useSession } from "./session";

type Props = { productId: string; stock: number };

type Status = { kind: "idle" } | { kind: "saving" } | { kind: "added"; quantity: number } | { kind: "error"; message: string };

export function AddToCart({ productId, stock }: Props) {
  const { user, ready, setCart } = useSession();
  const router = useRouter();
  const [quantity, setQuantity] = useState(1);
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const soldOut = stock <= 0;

  async function add() {
    if (!user) {
      router.push(`/sign-in?next=${encodeURIComponent(`/products/${productId}`)}`);
      return;
    }
    setStatus({ kind: "saving" });
    try {
      setCart(await api.addToCart(productId, quantity));
      setStatus({ kind: "added", quantity });
    } catch (error) {
      setStatus({
        kind: "error",
        message: error instanceof ApiError ? error.message : "Could not add to cart. Try again.",
      });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <QuantityStepper
          id="quantity"
          label="Quantity"
          value={quantity}
          max={stock}
          onChange={(next) => {
            setQuantity(next);
            setStatus({ kind: "idle" });
          }}
          disabled={soldOut}
        />
        <button
          type="button"
          className="btn btn-primary min-w-44 flex-1 sm:flex-none"
          onClick={add}
          disabled={soldOut || !ready || status.kind === "saving"}
        >
          {status.kind === "saving" ? "Adding to cart" : "Add to cart"}
        </button>
      </div>
      <div aria-live="polite" className="-mt-2 text-sm">
        {status.kind === "added" && (
          <p className="flex flex-wrap items-center gap-x-3">
            <span className="font-semibold text-pine">
              Added {status.quantity} to your cart.
            </span>
            <Link href="/cart" className="inline-flex min-h-11 items-center font-semibold underline">
              View cart
            </Link>
          </p>
        )}
        {status.kind === "error" && (
          <p role="alert" className="font-semibold text-ink">
            {status.message}
          </p>
        )}
        {soldOut && <p className="text-muted">This product is out of stock right now.</p>}
      </div>
    </div>
  );
}
