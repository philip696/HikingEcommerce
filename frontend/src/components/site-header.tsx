"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { signOut } from "@/lib/auth";

import { Logo } from "./logo";
import { useSession } from "./session";

const navLink =
  "inline-flex min-h-11 items-center rounded-lg px-1 font-medium text-ink hover:text-pine sm:px-2.5";

export function SiteHeader() {
  const { ready, user, cart } = useSession();
  const router = useRouter();
  const count = cart?.itemCount ?? 0;

  return (
    <header className="shell flex flex-wrap items-center gap-x-3 gap-y-3 pt-5 pb-4 sm:gap-x-6">
      <Logo />
      <form
        action="/search"
        role="search"
        className="order-last w-full md:order-none md:max-w-xl md:flex-1"
      >
        <label htmlFor="site-search" className="sr-only">
          Search hiking gear
        </label>
        <input
          id="site-search"
          name="q"
          type="search"
          placeholder="Search packs, boots, tents and more"
          className="field"
          autoComplete="off"
        />
      </form>
      <nav aria-label="Account" className="ml-auto flex items-center sm:gap-1">
        {ready && user ? (
          <button
            type="button"
            className={navLink}
            onClick={() => {
              signOut();
              router.push("/");
            }}
          >
            Sign out
          </button>
        ) : (
          <Link href="/sign-in" className={navLink}>
            Sign in
          </Link>
        )}
        <Link href="/orders" className={navLink}>
          Orders
        </Link>
        <Link
          href="/cart"
          className={`${navLink} gap-2`}
          aria-label={count ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : "Cart"}
        >
          Cart
          <span
            aria-hidden="true"
            className={`tabular inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-sm font-semibold ${count ? "bg-pine text-white" : "bg-hairline text-ink"}`}
          >
            {count}
          </span>
        </Link>
      </nav>
    </header>
  );
}
