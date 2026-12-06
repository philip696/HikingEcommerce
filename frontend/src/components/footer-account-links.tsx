"use client";

import Link from "next/link";

import { useSession } from "./session";

const linkClass = "inline-flex min-h-11 items-center text-muted hover:text-ink";

/** Account links in the footer; sign-in links only show to signed-out shoppers. */
export function FooterAccountLinks() {
  const { ready, user } = useSession();
  const signedIn = ready && Boolean(user);
  return (
    <ul>
      {!signedIn && (
        <>
          <li>
            <Link href="/sign-in" className={linkClass}>
              Sign in
            </Link>
          </li>
          <li>
            <Link href="/sign-up" className={linkClass}>
              Create an account
            </Link>
          </li>
        </>
      )}
      <li>
        <Link href="/orders" className={linkClass}>
          Your orders
        </Link>
      </li>
      <li>
        <Link href="/cart" className={linkClass}>
          Your cart
        </Link>
      </li>
    </ul>
  );
}
