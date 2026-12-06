import { Suspense } from "react";

import { BrandsSection, BrandsSectionFallback } from "@/components/home/brands-section";
import { CategoriesSection } from "@/components/home/categories-section";
import { Hero } from "@/components/home/hero";
import { PopularSection, PopularSectionFallback } from "@/components/home/popular-section";
import { MOUNTAIN_BACKDROP_ENABLED, QUOTES } from "@/components/mountain/config";
import { MountainBackdrop } from "@/components/mountain/mountain-backdrop";
import { QuoteInterlude } from "@/components/mountain/quote-interlude";

// The climb, valley to summit: the hero at the trailhead, brands at the
// treeline, popular gear on the ridge, categories above the haze, and the
// summit quote. Each section loads on its own, so one failure leaves the rest.
export default function HomePage() {
  return (
    <div data-mountain-home className="flex flex-col gap-16 sm:gap-24">
      <MountainBackdrop allow3D={MOUNTAIN_BACKDROP_ENABLED} />
      <Hero />
      <Suspense fallback={<BrandsSectionFallback />}>
        <BrandsSection />
      </Suspense>
      <QuoteInterlude quote={QUOTES.calling} />
      <Suspense fallback={<PopularSectionFallback />}>
        <PopularSection />
      </Suspense>
      <QuoteInterlude quote={QUOTES.tidings} />
      <Suspense fallback={null}>
        <CategoriesSection />
      </Suspense>
      <QuoteInterlude quote={QUOTES.summit} />
    </div>
  );
}
