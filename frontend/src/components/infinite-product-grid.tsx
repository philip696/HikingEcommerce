"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { api, ApiError } from "@/lib/api";
import type { Page, Product, ProductQuery } from "@/lib/types";

import { ProductTile } from "./product-tile";

/** Where more pages come from: the search listing or one brand's store. */
export type ListingSource =
  | { kind: "search"; query: ProductQuery }
  | { kind: "brand"; slug: string; query: ProductQuery };

type Props = {
  source: ListingSource;
  initial: Page<Product>;
  brandNames: Record<string, string>;
};

type Status = "idle" | "loading" | "error";

// Start loading the next batch well before the shopper reaches the end.
const PRELOAD_MARGIN = "800px 0px";

async function fetchPage(source: ListingSource, page: number): Promise<Page<Product>> {
  if (source.kind === "brand") {
    return (await api.getBrand(source.slug, { ...source.query, page })).products;
  }
  return (await api.listProducts({ ...source.query, page })).products;
}

export function InfiniteProductGrid({ source, initial, brandNames }: Props) {
  const [items, setItems] = useState(initial.items);
  const [page, setPage] = useState(initial.page);
  const [total, setTotal] = useState(initial.total);
  const [totalPages, setTotalPages] = useState(initial.totalPages);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const loading = useRef(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const hasMore = page < totalPages;

  const loadMore = useCallback(async () => {
    if (loading.current || page >= totalPages) return;
    loading.current = true;
    setStatus("loading");
    try {
      const next = await fetchPage(source, page + 1);
      setItems((current) => {
        // The catalog can change between batches; never show a product twice.
        const seen = new Set(current.map((p) => p.productID));
        return [...current, ...next.items.filter((p) => !seen.has(p.productID))];
      });
      setPage(next.page);
      setTotal(next.total);
      setTotalPages(next.totalPages);
      setStatus("idle");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load more products.");
      setStatus("error");
    } finally {
      loading.current = false;
    }
  }, [source, page, totalPages]);

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !hasMore || status !== "idle") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void loadMore();
      },
      { rootMargin: PRELOAD_MARGIN },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, status, loadMore]);

  return (
    <div className="flex flex-col gap-8">
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-4">
        {items.map((product) => (
          <li key={product.productID}>
            <ProductTile product={product} brandName={brandNames[product.brandId] ?? ""} />
          </li>
        ))}
      </ul>

      <div ref={sentinel} className="flex min-h-12 flex-col items-center gap-3 text-center">
        <p className="tabular text-sm text-muted" aria-live="polite">
          {hasMore ? `Showing ${items.length} of ${total} products` : total > 0 ? `Showing all ${total} products` : ""}
        </p>
        {status === "error" && (
          <p role="alert" className="text-sm font-semibold">
            {error}
          </p>
        )}
        {hasMore && (
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => void loadMore()}
            disabled={status === "loading"}
          >
            {status === "loading" ? "Loading products" : status === "error" ? "Retry" : "Load more products"}
          </button>
        )}
      </div>
    </div>
  );
}
