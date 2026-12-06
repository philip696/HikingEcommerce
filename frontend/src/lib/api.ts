// The one typed client for the Switchback API. Works in server and client
// components; signed-in calls attach the Cognito ID token.

import { assertConfigured, config } from "./config";
import { getIdToken, signOut } from "./auth";
import type {
  BrandSummary,
  BrandStore,
  Cart,
  CheckoutResult,
  OrderGroup,
  ProductDetail,
  ProductList,
  ProductQuery,
  Review,
  ReviewList,
} from "./types";

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Options = {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  auth?: boolean;
  query?: Record<string, string | number | undefined>;
};

function buildUrl(path: string, query?: Options["query"]): string {
  const url = new URL(config.apiUrl + path);
  for (const [key, value] of Object.entries(query || {})) {
    if (value !== undefined && value !== "") url.searchParams.set(key, String(value));
  }
  return url.toString();
}

async function request<T>(path: string, options: Options = {}): Promise<T> {
  assertConfigured();
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.auth) {
    const token = await getIdToken();
    if (!token) throw new ApiError(401, "Sign in to continue.");
    headers.Authorization = `Bearer ${token}`;
  }

  let response: Response;
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: options.method || "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "Could not reach the store. Check your connection and try again.");
  }

  const data = (await response.json().catch(() => null)) as
    | (T & { error?: string; message?: string })
    | null;
  if (!response.ok) {
    // The token was rejected (expired or revoked): drop the session so the UI
    // shows the signed-out state instead of repeating failed calls.
    if (response.status === 401 && options.auth && typeof window !== "undefined") signOut();
    const message =
      data?.error ||
      (response.status === 401 ? "Your session ended. Sign in again." : null) ||
      data?.message ||
      `The store returned an error (${response.status}). Try again.`;
    throw new ApiError(response.status, message);
  }
  if (data === null) throw new ApiError(response.status, "The store sent an empty response. Try again.");
  return data;
}

const enc = encodeURIComponent;

export const api = {
  listBrands: () => request<{ brands: BrandSummary[] }>("/brands"),

  getBrand: (slug: string, query: Omit<ProductQuery, "brand" | "q"> = {}) =>
    request<BrandStore>(`/brands/${enc(slug)}`, { query }),

  listProducts: (query: ProductQuery = {}) => request<ProductList>("/products", { query }),

  getProduct: (productId: string) => request<ProductDetail>(`/products/${enc(productId)}`),

  listReviews: (productId: string) => request<ReviewList>(`/products/${enc(productId)}/reviews`),

  submitReview: (productId: string, review: { rating: number; title: string; body: string }) =>
    request<{ review: Review; avgRating: number; reviewCount: number }>(
      `/products/${enc(productId)}/reviews`,
      { method: "POST", body: review, auth: true },
    ),

  getCart: () => request<Cart>("/cart", { auth: true }),

  addToCart: (productId: string, quantity: number) =>
    request<Cart>("/cart/items", { method: "POST", body: { productId, quantity }, auth: true }),

  updateCartLine: (productId: string, quantity: number) =>
    request<Cart>(`/cart/items/${enc(productId)}`, { method: "PATCH", body: { quantity }, auth: true }),

  removeCartLine: (productId: string) =>
    request<Cart>(`/cart/items/${enc(productId)}`, { method: "DELETE", auth: true }),

  listMyOrders: () => request<{ checkouts: OrderGroup[] }>("/orders", { auth: true }),

  checkout: () => request<CheckoutResult>("/checkout", { method: "POST", auth: true }),
};
