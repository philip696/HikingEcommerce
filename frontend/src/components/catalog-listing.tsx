import Link from "next/link";
import type { ReactNode } from "react";

import { listingHref, type ListingParams } from "@/lib/listing";
import type { CategoryFacet, Page, Product } from "@/lib/types";

import { InfiniteProductGrid, type ListingSource } from "./infinite-product-grid";
import { SortSelect } from "./sort-select";

type Props = {
  basePath: string;
  params: ListingParams;
  source: ListingSource;
  categories: CategoryFacet[];
  page: Page<Product>;
  brandNames: Record<string, string>;
  summary: ReactNode;
  emptyMessage: ReactNode;
};

export function CatalogListing({ basePath, params, source, categories, page, brandNames, summary, emptyMessage }: Props) {
  return (
    <div className="grid gap-8 md:grid-cols-[13rem_1fr] md:gap-10">
      <FilterColumn basePath={basePath} params={params} categories={categories} />
      <div className="flex min-w-0 flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-muted" aria-live="polite">
            {summary}
          </p>
          <SortSelect basePath={basePath} params={params} />
        </div>
        {page.items.length ? (
          // A new filter or sort is a new list: the key resets the loaded batches.
          <InfiniteProductGrid
            key={JSON.stringify(source)}
            source={source}
            initial={page}
            brandNames={brandNames}
          />
        ) : (
          <div className="rounded-tile bg-surface px-6 py-10">{emptyMessage}</div>
        )}
      </div>
    </div>
  );
}

function FilterColumn({ basePath, params, categories }: Pick<Props, "basePath" | "params" | "categories">) {
  const itemClass = "flex min-h-11 items-center justify-between gap-2 rounded-lg px-2 -mx-2 hover:underline hover:underline-offset-4";
  return (
    <aside aria-label="Filters" className="flex flex-col gap-7">
      <nav aria-labelledby="category-filter" className="flex flex-col gap-1">
        <h2 id="category-filter" className="mb-1 font-sans text-base font-semibold tracking-[-0.01em]">
          Category
        </h2>
        <Link
          href={listingHref(basePath, params, { category: undefined })}
          aria-current={params.category ? undefined : "true"}
          className={`${itemClass} ${params.category ? "text-ink" : "font-semibold text-ink"}`}
        >
          All categories
        </Link>
        {categories.map((c) => {
          const active = params.category?.toLowerCase() === c.name.toLowerCase();
          return (
            <Link
              key={c.name}
              href={listingHref(basePath, params, { category: c.name })}
              aria-current={active ? "true" : undefined}
              className={`${itemClass} ${active ? "font-semibold text-ink" : "text-ink"}`}
            >
              {c.name}
              <span className="tabular text-sm font-normal text-muted">{c.count}</span>
            </Link>
          );
        })}
      </nav>

      <form action={basePath} className="flex flex-col gap-3">
        <h2 className="font-sans text-base font-semibold tracking-[-0.01em]">Price</h2>
        {params.q && <input type="hidden" name="q" value={params.q} />}
        {params.category && <input type="hidden" name="category" value={params.category} />}
        {params.sort && <input type="hidden" name="sort" value={params.sort} />}
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-sm text-muted">
            Min, $
            <input name="min" type="number" min="0" step="1" inputMode="numeric" defaultValue={params.min} className="field tabular" />
          </label>
          <label className="flex flex-col gap-1 text-sm text-muted">
            Max, $
            <input name="max" type="number" min="0" step="1" inputMode="numeric" defaultValue={params.max} className="field tabular" />
          </label>
        </div>
        <button type="submit" className="btn btn-quiet">
          Apply price
        </button>
        {(params.min || params.max) && (
          <Link
            href={listingHref(basePath, params, { min: undefined, max: undefined })}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-ink hover:underline"
          >
            Clear price
          </Link>
        )}
      </form>
    </aside>
  );
}
