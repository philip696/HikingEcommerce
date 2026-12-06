"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { signOut } from "@/lib/auth";

import { Logo } from "./logo";
import { useSession } from "./session";

const navLink = "inline-flex min-h-11 items-center rounded-full px-3 font-medium text-ink hover:bg-ink/5";
const menuLink = "flex min-h-12 items-center text-lg font-medium";

type Props = {
  /** Category links for the phone menu, rendered on the server. */
  menuCategories: ReactNode;
};

function CartCount({ count }: { count: number }) {
  return (
    <span
      aria-hidden="true"
      className={`tabular inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-sm font-semibold ${count ? "bg-ink text-surface" : "bg-hairline text-ink"}`}
    >
      {count}
    </span>
  );
}

function SearchField({ id }: { id: string }) {
  return (
    <form action="/search" role="search" className="w-full">
      <input
        id={id}
        name="q"
        type="search"
        aria-label="Search gear and brands"
        placeholder="Search gear and brands"
        className="field field-pill"
        autoComplete="off"
      />
    </form>
  );
}

export function SiteHeader({ menuCategories }: Props) {
  const { ready, user, cart } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(pathname);
  const menuId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const count = cart?.itemCount ?? 0;
  const signedIn = ready && Boolean(user);
  const cartLabel = count ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart";

  // Navigating away closes the menu.
  if (open && openedAt !== pathname) {
    setOpen(false);
    setOpenedAt(pathname);
  }

  useEffect(() => {
    if (!open) return;
    panelRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const accountLinks = (className: string, close?: () => void) => (
    <>
      {signedIn ? (
        <button
          type="button"
          className={className}
          onClick={() => {
            close?.();
            signOut();
            router.push("/");
          }}
        >
          Sign out
        </button>
      ) : (
        <Link href="/sign-in" className={className} onClick={close}>
          Sign in
        </Link>
      )}
      <Link href="/orders" className={className} onClick={close}>
        Orders
      </Link>
      <Link href="/cart" className={`${className} gap-2`} aria-label={cartLabel} onClick={close}>
        Cart
        <CartCount count={count} />
      </Link>
    </>
  );

  return (
    <header className="sticky top-0 z-30 bg-stone">
      <div className="shell flex flex-wrap items-center gap-x-6 gap-y-3 pt-4 pb-4">
        <Logo />
        <div className="order-last w-full md:order-none md:max-w-2xl md:flex-1">
          <SearchField id="site-search" />
        </div>
        <nav aria-label="Account" className="ml-auto hidden items-center gap-1 md:flex">
          {accountLinks(navLink)}
        </nav>
        <button
          ref={buttonRef}
          type="button"
          className="btn btn-quiet ml-auto min-h-11 px-4 md:hidden"
          aria-expanded={open}
          aria-controls={menuId}
          onClick={() => {
            setOpenedAt(pathname);
            setOpen((value) => !value);
          }}
        >
          {open ? "Close" : "Menu"}
          {count > 0 && <CartCount count={count} />}
        </button>
      </div>
      {open && (
        <div
          ref={panelRef}
          id={menuId}
          className="absolute inset-x-0 top-full max-h-[calc(100svh-8rem)] overflow-y-auto border-y border-hairline bg-stone md:hidden"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) setOpen(false);
          }}
        >
          <div className="shell flex flex-col gap-6 py-6">
            <nav aria-label="Account menu" className="flex flex-col">
              {accountLinks(menuLink, () => setOpen(false))}
            </nav>
            <nav aria-label="Category menu" className="flex flex-col border-t border-hairline pt-4">
              {menuCategories}
            </nav>
          </div>
        </div>
      )}
    </header>
  );
}
