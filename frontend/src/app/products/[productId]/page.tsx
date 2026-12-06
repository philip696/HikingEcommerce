import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AddToCart } from "@/components/add-to-cart";
import { Gallery } from "@/components/gallery";
import { ProductGrid } from "@/components/product-tile";
import { Reviews } from "@/components/reviews";
import { PageSkeleton } from "@/components/skeletons";
import { RatingSummary } from "@/components/stars";
import { StockNote } from "@/components/stock-note";
import { api, ApiError } from "@/lib/api";
import { formatPrice } from "@/lib/format";

export default function ProductPage({ params }: PageProps<"/products/[productId]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ProductDetail params={params} />
    </Suspense>
  );
}

async function ProductDetail({ params }: { params: PageProps<"/products/[productId]">["params"] }) {
  const { productId } = await params;
  let detail;
  let reviews;
  try {
    [detail, reviews] = await Promise.all([api.getProduct(productId), api.listReviews(productId)]);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
  const { product, brand, moreFromBrand } = detail;
  const specs = Object.entries(product.specs).sort(([a], [b]) => a.localeCompare(b));

  return (
    <div className="flex flex-col gap-16">
      <div className="grid gap-8 md:grid-cols-2 md:gap-12">
        <Gallery images={product.images} name={product.name} id={product.productID} category={product.category} />

        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-2">
            {brand && (
              <Link href={`/brands/${brand.slug}`} className="w-fit font-semibold text-ink hover:underline">
                {brand.name}
              </Link>
            )}
            <h1 className="text-3xl sm:text-4xl">{product.name}</h1>
            <a href="#reviews" className="w-fit">
              <RatingSummary rating={product.avgRating} count={product.reviewCount} />
            </a>
          </div>

          <div className="flex flex-col gap-4 rounded-tile bg-surface p-5">
            <div className="flex items-baseline justify-between gap-4">
              <p className="tabular text-2xl font-semibold">{formatPrice(product.priceCents)}</p>
              <StockNote stock={product.stock} />
            </div>
            <AddToCart productId={product.productID} stock={product.stock} />
          </div>

          {product.description && <p className="max-w-prose text-lg text-ink/85">{product.description}</p>}

          {specs.length > 0 && (
            <section aria-labelledby="specs-heading" className="flex flex-col gap-2">
              <h2 id="specs-heading" className="font-sans text-lg font-semibold tracking-[-0.01em]">
                Specs
              </h2>
              <dl className="grid grid-cols-[minmax(8rem,auto)_1fr] gap-x-6">
                {specs.map(([label, value]) => (
                  <div key={label} className="col-span-2 grid grid-cols-subgrid border-b border-hairline py-2.5">
                    <dt className="text-muted">{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      </div>

      <Reviews productId={product.productID} initial={reviews} />

      {brand && moreFromBrand.length > 0 && (
        <section aria-labelledby="more-heading" className="flex flex-col gap-5">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="more-heading" className="text-2xl">
              More from {brand.name}
            </h2>
            <Link href={`/brands/${brand.slug}`} className="inline-flex min-h-11 items-center font-semibold text-ink hover:underline">
              Visit the store
            </Link>
          </div>
          <ProductGrid products={moreFromBrand} brandNames={{ [brand.brandId]: brand.name }} />
        </section>
      )}
    </div>
  );
}
