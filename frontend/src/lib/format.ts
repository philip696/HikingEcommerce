const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function formatPrice(cents: number): string {
  return usd.format(cents / 100);
}

export const LOW_STOCK = 5;

export function stockNote(stock: number): { text: string; low: boolean } {
  if (stock <= 0) return { text: "Out of stock", low: true };
  return { text: `${stock} in stock`, low: stock <= LOW_STOCK };
}

const dateFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export function formatDate(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : dateFormat.format(date);
}

export function reviewLabel(count: number): string {
  return count === 1 ? "1 review" : `${count} reviews`;
}

const TINTS = ["bg-tint-1", "bg-tint-2", "bg-tint-3", "bg-tint-4"] as const;

/** A stable tile tint per id, so a product keeps its colour across pages. */
export function tintFor(id: string): (typeof TINTS)[number] {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return TINTS[hash % TINTS.length];
}

/** Dollars typed in a filter field to integer cents, or undefined when blank or invalid. */
export function dollarsToCents(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return undefined;
  return Math.round(number * 100);
}
