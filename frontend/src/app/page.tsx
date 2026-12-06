import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { BrandMark } from "@/components/brand-mark";
import { ContourLines } from "@/components/contour-lines";
import { MOUNTAIN_BACKDROP_ENABLED, QUOTES } from "@/components/mountain/config";
import { MountainBackdrop } from "@/components/mountain/mountain-backdrop";
import { MountainPanel } from "@/components/mountain/mountain-panel";
import { QuoteInterlude } from "@/components/mountain/quote-interlude";
import { TrailheadBubble } from "@/components/mountain/trailhead-bubble";
import { ProductGrid } from "@/components/product-tile";
import { GridSkeleton } from "@/components/skeletons";
import { api } from "@/lib/api";

export default function HomePage() {
  if (!MOUNTAIN_BACKDROP_ENABLED) {
    return (
      <div className="flex flex-col gap-14">
        <HomeHero surface="rounded-hero bg-sage" />
        <Suspense fallback={<HomeFallback />}>
          <HomeCatalog />
        </Suspense>
      </div>
    );
  }

  // The climb: the hero and the hiker at the trailhead fill the first screen at
  // dawn, each section sits on a readable panel over the mountain, and two
  // quotes mark the way to the summit.
  return (
    <div data-mountain-home className="flex flex-col gap-14">
      <MountainBackdrop />
      <div data-trailhead className="flex min-h-[calc(100svh-11rem)] flex-col">
        <HomeHero surface="mountain-panel" />
        <TrailheadBubble />
      </div>
      <Suspense
        fallback={
          <MountainPanel>
            <HomeFallback />
          </MountainPanel>
        }
      >
        <HomeCatalog mountain />
      </Suspense>
    </div>
  );
}

function HomeHero({ surface }: { surface: string }) {
  return (
    <section className={`relative overflow-hidden ${surface} px-6 py-12 sm:px-12 sm:py-16`}>
      <ContourLines className="pointer-events-none absolute -top-10 -right-[45%] w-[95%] sm:top-0 sm:-right-10 sm:h-full sm:w-auto" />
      <div className="relative flex max-w-xl flex-col items-start gap-4">
        <h1 className="text-[2.25rem] leading-[1.08] tracking-[-0.03em] sm:text-display">
          Gear for the long way up
        </h1>
        <p className="max-w-md text-lg text-ink/80">
          Packs, boots, layers and stoves from outdoor brands, each with its own store.
        </p>
        <Link href="/search" className="btn btn-primary mt-2">
          Shop all gear
        </Link>
      </div>
    </section>
  );
}

async function HomeCatalog({ mountain = false }: { mountain?: boolean }) {
  const [{ brands }, popular] = await Promise.all([
    api.listBrands(),
    api.listProducts({ sort: "relevance", pageSize: 8 }),
  ]);
  const brandNames = Object.fromEntries(brands.map((b) => [b.brandId, b.name]));
  // The row shows the five brands with the most products; the rest are one click away.
  const featured = [...brands]
    .sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name))
    .slice(0, 5);

  const brandsSection = (
    <section aria-labelledby="brands-heading" className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="brands-heading" className="text-2xl">
          Brands
        </h2>
        {brands.length > featured.length && (
          <Link href="/brands" className="inline-flex min-h-11 items-center font-semibold text-pine hover:underline">
            See all {brands.length} brands
          </Link>
        )}
      </div>
      <ul className="-mx-5 flex snap-x scroll-px-5 gap-4 overflow-x-auto px-5 pb-2 sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-5">
        {featured.map((brand) => (
          <li key={brand.brandId} className="w-[42%] shrink-0 snap-start sm:w-auto">
            <Link
              href={`/brands/${brand.slug}`}
              className="group flex flex-col gap-2 rounded-tile"
            >
              <BrandMark
                brand={brand}
                className="aspect-[4/3] w-full border border-transparent transition-colors group-hover:border-hairline"
              />
              <span className="font-semibold group-hover:text-pine">{brand.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );

  const popularSection = (
    <section aria-labelledby="popular-heading" className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="popular-heading" className="text-2xl">
          Popular products
        </h2>
        <Link href="/search" className="inline-flex min-h-11 items-center font-semibold text-pine hover:underline">
          See all gear
        </Link>
      </div>
      <ProductGrid products={popular.products.items} brandNames={brandNames} />
    </section>
  );

  if (!mountain) {
    return (
      <>
        {brandsSection}
        {popularSection}
      </>
    );
  }
  return <MountainCatalog brands={brandsSection} popular={popularSection} />;
}

function MountainCatalog({ brands, popular }: { brands: ReactNode; popular: ReactNode }) {
  return (
    <>
      <MountainPanel>{brands}</MountainPanel>
      <QuoteInterlude quote={QUOTES[0]} />
      <MountainPanel>{popular}</MountainPanel>
      <QuoteInterlude quote={QUOTES[1]} />
    </>
  );
}

function HomeFallback() {
  return (
    <div className="flex flex-col gap-14" aria-busy="true">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="aspect-[4/3] rounded-tile bg-surface" />
        ))}
      </div>
      <GridSkeleton count={8} />
    </div>
  );
}
