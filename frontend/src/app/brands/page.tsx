import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { BrandMark } from "@/components/brand-mark";
import { api } from "@/lib/api";

export const metadata: Metadata = { title: "All brands" };

export default function BrandsPage() {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-3xl">All brands</h1>
      <Suspense fallback={<BrandGridFallback />}>
        <BrandGrid />
      </Suspense>
    </div>
  );
}

async function BrandGrid() {
  const { brands } = await api.listBrands();
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
      {brands.map((brand) => (
        <li key={brand.brandId}>
          <Link href={`/brands/${brand.slug}`} className="group flex flex-col gap-2 rounded-tile">
            <BrandMark
              brand={brand}
              className="aspect-[4/3] w-full border border-transparent transition-colors group-hover:border-hairline"
            />
            <span className="font-semibold group-hover:underline group-hover:underline-offset-4">{brand.name}</span>
            <span className="-mt-2 text-sm text-muted">
              {brand.productCount === 1 ? "1 product" : `${brand.productCount} products`}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function BrandGridFallback() {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5" aria-busy="true">
      {Array.from({ length: 10 }, (_, i) => (
        <div key={i} className="aspect-[4/3] rounded-tile bg-surface" />
      ))}
    </div>
  );
}
