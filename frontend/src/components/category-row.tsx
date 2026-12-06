import Link from "next/link";

import { api } from "@/lib/api";

const rowClass = "flex min-h-12 gap-6 overflow-x-auto border-b border-hairline pb-1";

export async function CategoryRow() {
  let categories: string[] = [];
  try {
    categories = (await api.listProducts({ pageSize: 1 })).categories.map((c) => c.name);
  } catch {
    // The row is navigation only; the page itself reports API errors.
    return (
      <div className="shell">
        <div className={rowClass} />
      </div>
    );
  }
  return (
    <div className="shell">
    <nav aria-label="Categories" className={rowClass}>
      <Link
        href="/search"
        className="inline-flex min-h-11 shrink-0 items-center rounded-lg text-muted hover:text-ink"
      >
        All gear
      </Link>
      {categories.map((name) => (
        <Link
          key={name}
          href={`/search?category=${encodeURIComponent(name)}`}
          className="inline-flex min-h-11 shrink-0 items-center rounded-lg text-muted hover:text-ink"
        >
          {name}
        </Link>
      ))}
    </nav>
    </div>
  );
}

export function CategoryRowFallback() {
  return (
    <div className="shell" aria-hidden="true">
      <div className={rowClass} />
    </div>
  );
}
