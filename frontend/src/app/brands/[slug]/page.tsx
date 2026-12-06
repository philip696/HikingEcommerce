import { notFound } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";

import { BrandMark } from "@/components/brand-mark";
import { CatalogListing } from "@/components/catalog-listing";
import { PageSkeleton } from "@/components/skeletons";
import { api, ApiError } from "@/lib/api";
import { parseListingParams, toProductQuery } from "@/lib/listing";

export default function BrandPage({ params, searchParams }: PageProps<"/brands/[slug]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <BrandStore params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function BrandStore({ params, searchParams }: PageProps<"/brands/[slug]">) {
  const { slug } = await params;
  // Brand stores filter by category and price; text search lives on /search.
  const listing = { ...parseListingParams(await searchParams), q: undefined };
  const query = toProductQuery(listing);

  let store;
  try {
    store = await api.getBrand(slug, query);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const { brand, productCount, categories, products } = store;
  const countLabel = productCount === 1 ? "1 product" : `${productCount} products`;
  // The header already shows the full count; the listing only says when filters narrow it.
  const shown = products.total === productCount ? "" : `Showing ${products.total} of ${countLabel}`;

  return (
    <div className="flex flex-col gap-10">
      <header className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-7">
        <BrandMark brand={brand} className="size-28 shrink-0" />
        <div className="flex max-w-2xl flex-col gap-2">
          <h1 className="text-3xl sm:text-4xl">{brand.name}</h1>
          {brand.blurb && <p className="text-lg text-ink/80">{brand.blurb}</p>}
          <p className="text-sm text-muted">{countLabel}</p>
        </div>
      </header>
      <CatalogListing
        basePath={`/brands/${brand.slug}`}
        params={listing}
        source={{ kind: "brand", slug: brand.slug, query }}
        categories={categories}
        page={products}
        brandNames={{ [brand.brandId]: brand.name }}
        summary={shown}
        emptyMessage={
          <div className="flex flex-col items-start gap-3">
            <p className="font-semibold">No {brand.name} products match these filters.</p>
            <Link href={`/brands/${brand.slug}`} className="btn btn-quiet">
              Clear filters
            </Link>
          </div>
        }
      />
    </div>
  );
}
