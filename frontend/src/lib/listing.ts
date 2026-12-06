import { dollarsToCents } from "./format";
import type { ProductQuery, SortKey } from "./types";

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "relevance", label: "Most relevant" },
  { value: "price-asc", label: "Price, low to high" },
  { value: "price-desc", label: "Price, high to low" },
  { value: "rating", label: "Highest rated" },
];

/** Products per batch; the listing loads the next batch as the shopper scrolls. */
export const PAGE_SIZE = 24;

/** The listing state as it appears in the URL (prices in whole dollars). */
export type ListingParams = {
  q?: string;
  category?: string;
  min?: string;
  max?: string;
  sort?: SortKey;
};

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v && v.trim() ? v.trim() : undefined;
}

export function parseListingParams(raw: RawParams): ListingParams {
  const sort = first(raw.sort);
  const min = first(raw.min);
  const max = first(raw.max);
  return {
    q: first(raw.q)?.slice(0, 100),
    category: first(raw.category),
    min: dollarsToCents(min) === undefined ? undefined : min,
    max: dollarsToCents(max) === undefined ? undefined : max,
    sort: SORT_OPTIONS.some((o) => o.value === sort) ? (sort as SortKey) : undefined,
  };
}

export function toProductQuery(params: ListingParams): ProductQuery {
  let minPrice = dollarsToCents(params.min);
  let maxPrice = dollarsToCents(params.max);
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    [minPrice, maxPrice] = [maxPrice, minPrice];
  }
  return {
    q: params.q,
    category: params.category,
    minPrice,
    maxPrice,
    sort: params.sort,
    pageSize: PAGE_SIZE,
  };
}

/** A listing URL with some params changed. */
export function listingHref(basePath: string, params: ListingParams, changes: Partial<ListingParams>): string {
  const next: ListingParams = { ...params, ...changes };
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(next)) {
    if (value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return query ? `${basePath}?${query}` : basePath;
}
