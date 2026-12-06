import Link from "next/link";

import { ProductGrid } from "@/components/product-tile";
import { GridSkeleton } from "@/components/skeletons";
import { api } from "@/lib/api";

import { loadBrands } from "./home-data";
import { HomePanel, panelLink } from "./home-panel";
import { SectionError } from "./section-error";

const COUNT = 8;

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <HomePanel
      id="popular"
      headingId="popular-heading"
      heading="Popular on the trail"
      aside={
        <Link href="/search" className={panelLink}>
          See all gear
        </Link>
      }
    >
      {children}
    </HomePanel>
  );
}

async function loadPopular() {
  const [brands, list] = await Promise.all([loadBrands(), api.listProducts({ sort: "relevance", pageSize: COUNT })]);
  return { brandNames: Object.fromEntries(brands.map((b) => [b.brandId, b.name])), products: list.products.items };
}

export async function PopularSection() {
  let data;
  try {
    data = await loadPopular();
  } catch (error: unknown) {
    console.error("Home: popular products did not load", error);
    return (
      <Panel>
        <SectionError message="Products did not load." />
      </Panel>
    );
  }
  return (
    <Panel>
      {data.products.length === 0 ? (
        <p className="text-lg">There are no products in the shop yet.</p>
      ) : (
        <ProductGrid products={data.products} brandNames={data.brandNames} />
      )}
    </Panel>
  );
}

export function PopularSectionFallback() {
  return (
    <Panel>
      <div aria-busy="true">
        <span className="sr-only">Loading products</span>
        <GridSkeleton count={COUNT} />
      </div>
    </Panel>
  );
}
