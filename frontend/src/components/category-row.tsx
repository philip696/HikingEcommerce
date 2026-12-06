import Link from "next/link";

import { api } from "@/lib/api";

const rowClass = "flex min-h-12 gap-6 overflow-x-auto border-b border-hairline pb-1";
const linkClass = "inline-flex min-h-11 shrink-0 items-center rounded-lg text-muted hover:text-ink";
// The row is desktop only; on phones the same links are in the header menu.
const bandClass = "hidden bg-stone md:block";

async function categoryNames(): Promise<string[] | null> {
  try {
    return (await api.listProducts({ pageSize: 1 })).categories.map((c) => c.name);
  } catch {
    // Navigation only; the page itself reports API errors.
    return null;
  }
}

export async function CategoryRow() {
  const categories = await categoryNames();
  return (
    <div className={bandClass}>
      <div className="shell">
        {categories === null ? (
          <div className={rowClass} />
        ) : (
          <nav aria-label="Categories" className={rowClass}>
            <Link href="/search" className={linkClass}>
              All gear
            </Link>
            {categories.map((name) => (
              <Link key={name} href={`/search?category=${encodeURIComponent(name)}`} className={linkClass}>
                {name}
              </Link>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}

export function CategoryRowFallback() {
  return (
    <div className={bandClass} aria-hidden="true">
      <div className="shell">
        <div className={rowClass} />
      </div>
    </div>
  );
}

/** Category links for the phone menu panel. */
export async function MenuCategoryLinks() {
  const categories = await categoryNames();
  if (!categories) return null;
  return (
    <ul>
      <li>
        <Link href="/search" className="flex min-h-11 items-center text-lg">
          All gear
        </Link>
      </li>
      {categories.map((name) => (
        <li key={name}>
          <Link href={`/search?category=${encodeURIComponent(name)}`} className="flex min-h-11 items-center text-lg">
            {name}
          </Link>
        </li>
      ))}
    </ul>
  );
}
