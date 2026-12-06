"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { api } from "@/lib/api";
import { currentUser, subscribe } from "@/lib/auth";
import type { Cart, User } from "@/lib/types";

type SessionValue = {
  /** False during server render and hydration, before localStorage is read. */
  ready: boolean;
  user: User | null;
  cart: Cart | null;
  setCart: (cart: Cart | null) => void;
  refreshCart: () => Promise<Cart | null>;
};

const SessionContext = createContext<SessionValue | null>(null);

const noopSubscribe = () => () => {};

export function SessionProvider({ children }: { children: ReactNode }) {
  const ready = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const user = useSyncExternalStore(subscribe, currentUser, () => null);
  const [cartState, setCartState] = useState<{ owner: string; cart: Cart } | null>(null);
  const cart = user && cartState?.owner === user.sub ? cartState.cart : null;

  const setCart = useCallback(
    (next: Cart | null) => {
      setCartState(next && user ? { owner: user.sub, cart: next } : null);
    },
    [user],
  );

  const refreshCart = useCallback(async () => {
    if (!user) return null;
    try {
      const next = await api.getCart();
      setCartState({ owner: user.sub, cart: next });
      return next;
    } catch {
      // The header count is a convenience; the cart page shows real errors.
      return null;
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    api
      .getCart()
      .then((next) => {
        if (!cancelled) setCartState({ owner: user.sub, cart: next });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user]);

  const value = useMemo(
    () => ({ ready, user, cart, setCart, refreshCart }),
    [ready, user, cart, setCart, refreshCart],
  );
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}
