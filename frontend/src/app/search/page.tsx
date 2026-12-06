import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { CatalogListing } from "@/components/catalog-listing";
import { PageSkeleton } from "@/components/skeletons";
import { api } from "@/lib/api";
import { parseListingParams, toProductQuery } from "@/lib/listing";

export const metadata: Metadata = { title: "Shop gear" };

export default function SearchPage({ searchParams }: PageProps<"/search">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <SearchResults searchParams={searchParams} />
    </Suspense>
  );
}

async function SearchResults({ searchParams }: { searchParams: PageProps<"/search">["searchParams"] }) {
  const params = parseListingParams(await searchParams);
  const query = toProductQuery(params);
  const { categories, brands, products } = await api.listProducts(query);
  const brandNames = Object.fromEntries(brands.map((b) => [b.brandId, b.name]));
  const heading = params.q ? `Results for “${params.q}”` : params.category ?? "All gear";
  const count = products.total === 1 ? "1 product" : `${products.total} products`;

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl">{heading}</h1>
      <CatalogListing
        basePath="/search"
        params={params}
        source={{ kind: "search", query }}
        categories={categories}
        page={products}
        brandNames={brandNames}
        summary={count}
        emptyMessage={
          <div className="flex flex-col items-start gap-3">
            <p className="font-semibold">No products match these filters.</p>
            <p className="text-muted">Try a shorter search, another category or a wider price range.</p>
            <Link href="/search" className="btn btn-quiet">
              Clear search and filters
            </Link>
          </div>
        }
      />
    </div>
  );
}
