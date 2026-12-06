import Link from "next/link";

import { api } from "@/lib/api";

import { HomePanel } from "./home-panel";

const linkClass =
  "inline-flex min-h-11 items-center font-serif text-[2rem] leading-tight underline-offset-[6px] hover:underline sm:text-[2.5rem]";

/** The category list as large serif links. Hidden if the catalog does not answer. */
export async function CategoriesSection() {
  let names: string[];
  try {
    names = (await api.listProducts({ pageSize: 1 })).categories.map((c) => c.name);
  } catch (error: unknown) {
    console.error("Home: categories did not load", error);
    return null;
  }
  if (names.length === 0) return null;
  return (
    <HomePanel headingId="categories-heading" heading="Shop by category">
      <ul className="flex flex-wrap gap-x-8 gap-y-1">
        {names.map((name) => (
          <li key={name}>
            <Link href={`/search?category=${encodeURIComponent(name)}`} className={linkClass}>
              {name}
            </Link>
          </li>
        ))}
        <li>
          <Link href="/search" className={linkClass}>
            All gear
          </Link>
        </li>
      </ul>
    </HomePanel>
  );
}
