import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { api } from "@/lib/api";

import { FooterAccountLinks } from "./footer-account-links";
import { Logo } from "./logo";

const linkClass = "inline-flex min-h-11 items-center text-muted hover:text-ink";

// Placeholder store contact details for the demo. Replace with real ones.
const STORE = {
  name: "Switchback Outfitters",
  street: "48 Trailhead Road",
  city: "Pine Hollow, CO 80000",
  phoneDisplay: "+1 (555) 010-0142",
  phoneHref: "tel:+15550100142",
  mail: "hello@switchback.example",
} as const;

const STORE_DETAILS = [
  "Orders ship within 2 business days",
  "Free returns within 30 days",
  "Customer care Monday to Friday, 9:00 to 17:00 MT",
] as const;

type ColumnProps = { id: string; title: string; className?: string; children: ReactNode };

function Column({ id, title, className = "", children }: ColumnProps) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <h2 id={id} className="text-base font-semibold tracking-[-0.01em] text-ink">
        {title}
      </h2>
      {children}
    </div>
  );
}

async function CategoryLinks() {
  let categories: string[] = [];
  try {
    categories = (await api.listProducts({ pageSize: 1 })).categories.map((c) => c.name);
  } catch {
    // Category links are a shortcut only; the static links above still work.
    return null;
  }
  return categories.map((name) => (
    <li key={name}>
      <Link href={`/search?category=${encodeURIComponent(name)}`} className={linkClass}>
        {name}
      </Link>
    </li>
  ));
}

export function SiteFooter() {
  return (
    <footer className="shell mt-auto">
      <div className="grid grid-cols-2 gap-x-6 gap-y-10 border-t border-hairline pt-12 pb-10 lg:grid-cols-[1.5fr_1fr_1fr_1.3fr_1.3fr]">
        <div className="col-span-2 flex max-w-sm flex-col gap-3 lg:col-span-1">
          <Logo />
          <p className="text-muted">
            Hiking gear from independent outdoor brands, each with its own store.
          </p>
        </div>

        <nav aria-labelledby="footer-shop">
          <Column id="footer-shop" title="Shop">
            <ul>
              <li>
                <Link href="/search" className={linkClass}>
                  All gear
                </Link>
              </li>
              <li>
                <Link href="/brands" className={linkClass}>
                  All brands
                </Link>
              </li>
              <Suspense fallback={null}>
                <CategoryLinks />
              </Suspense>
            </ul>
          </Column>
        </nav>

        <nav aria-labelledby="footer-account">
          <Column id="footer-account" title="Your account">
            <FooterAccountLinks />
          </Column>
        </nav>

        <Column id="footer-store" title="Store details" className="col-span-2 sm:col-span-1">
          <ul className="flex flex-col gap-2 pt-2.5 text-muted">
            {STORE_DETAILS.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </Column>

        <Column id="footer-contact" title="Contact" className="col-span-2 sm:col-span-1">
          <address className="flex flex-col pt-2.5 text-muted not-italic">
            <span>{STORE.name}</span>
            <span>{STORE.street}</span>
            <span>{STORE.city}</span>
            <a href={STORE.phoneHref} className={`${linkClass} tabular mt-1`}>
              {STORE.phoneDisplay}
            </a>
            <a href={`mailto:${STORE.mail}`} className={linkClass}>
              {STORE.mail}
            </a>
          </address>
        </Column>
      </div>

      <div className="flex flex-col gap-1 border-t border-hairline py-6 text-sm text-muted sm:flex-row sm:justify-between sm:gap-6">
        <p>Switchback is a demo store. Payments are simulated and no real money moves.</p>
        <p>&copy; {STORE.name}</p>
      </div>
    </footer>
  );
}
