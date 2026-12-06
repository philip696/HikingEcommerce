import Link from "next/link";

import { BrandMark } from "@/components/brand-mark";

import { loadBrands } from "./home-data";
import { HomePanel, panelLink } from "./home-panel";
import { SectionError } from "./section-error";

const FEATURED = 5;
const tileRow = "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5";

function Panel({ total, children }: { total?: number; children: React.ReactNode }) {
  const aside =
    total && total > FEATURED ? (
      <Link href="/brands" className={panelLink}>
        See all {total} brands
      </Link>
    ) : null;
  return (
    <HomePanel id="brands" headingId="brands-heading" heading="Brands" aside={aside}>
      {children}
    </HomePanel>
  );
}

export async function BrandsSection() {
  let brands;
  try {
    brands = await loadBrands();
  } catch (error: unknown) {
    console.error("Home: brands did not load", error);
    return (
      <Panel>
        <SectionError message="Brands did not load." />
      </Panel>
    );
  }
  // The five brands with the most products; the rest are one click away.
  const featured = [...brands]
    .sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name))
    .slice(0, FEATURED);
  return (
    <Panel total={brands.length}>
      {featured.length === 0 ? (
        <p className="text-lg">There are no brands in the shop yet.</p>
      ) : (
        <ul className={tileRow}>
          {featured.map((brand) => (
            <li key={brand.brandId}>
              <Link href={`/brands/${brand.slug}`} className="group flex flex-col gap-2 rounded-tile">
                <BrandMark
                  brand={brand}
                  tone="bg-stone"
                  className="aspect-[4/3] w-full transition-transform duration-300 ease-out group-hover:-translate-y-0.5 motion-reduce:transition-none"
                />
                <span className="font-semibold underline-offset-4 group-hover:underline">{brand.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function BrandsSectionFallback() {
  return (
    <Panel>
      <div className={tileRow} aria-hidden="true">
        {Array.from({ length: FEATURED }, (_, i) => (
          <div key={i} className="flex flex-col gap-2">
            <div className="aspect-[4/3] rounded-tile bg-ink/[0.07]" />
            <div className="h-6 py-1">
              <div className="h-full w-1/2 rounded bg-ink/[0.07]" />
            </div>
          </div>
        ))}
      </div>
    </Panel>
  );
}
