import Link from "next/link";

import { formatPrice } from "@/lib/format";
import type { Product } from "@/lib/types";

import { ProductImage } from "./product-image";
import { RatingSummary } from "./stars";

type Props = { product: Product; brandName: string };

export function ProductTile({ product, brandName }: Props) {
  return (
    <article className="group relative flex flex-col gap-3">
      <ProductImage
        src={product.images[0]}
        alt=""
        id={product.productID}
        category={product.category}
        className="aspect-square w-full"
      />
      <div className="flex flex-col gap-0.5">
        <p className="text-sm text-muted">{brandName}</p>
        <h3 className="text-base font-semibold tracking-[-0.01em]">
          <Link
            href={`/products/${encodeURIComponent(product.productID)}`}
            className="after:absolute after:inset-0 after:rounded-tile group-hover:underline group-hover:underline-offset-4"
          >
            {product.name}
          </Link>
        </h3>
        <p className="tabular font-semibold">{formatPrice(product.priceCents)}</p>
        <RatingSummary rating={product.avgRating} count={product.reviewCount} />
      </div>
    </article>
  );
}

type GridProps = { products: Product[]; brandNames: Record<string, string> };

export function ProductGrid({ products, brandNames }: GridProps) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-4">
      {products.map((product) => (
        <li key={product.productID}>
          <ProductTile product={product} brandName={brandNames[product.brandId] ?? ""} />
        </li>
      ))}
    </ul>
  );
}
