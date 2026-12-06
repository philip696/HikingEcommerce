export type Brand = {
  brandId: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  blurb: string;
};

export type BrandSummary = Brand & { productCount: number };

export type Product = {
  productID: string;
  name: string;
  brandId: string;
  category: string;
  priceCents: number;
  description: string;
  specs: Record<string, string>;
  images: string[];
  avgRating: number;
  reviewCount: number;
  stock: number;
};

export type Page<T> = {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

export type CategoryFacet = { name: string; count: number };

export type SortKey = "relevance" | "price-asc" | "price-desc" | "rating";

export type ProductQuery = {
  q?: string;
  brand?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: SortKey;
  page?: number;
  pageSize?: number;
};

export type ProductList = {
  categories: CategoryFacet[];
  brands: Brand[];
  products: Page<Product>;
};

export type BrandStore = {
  brand: Brand;
  productCount: number;
  categories: CategoryFacet[];
  products: Page<Product>;
};

export type ProductDetail = {
  product: Product;
  brand: Brand | null;
  moreFromBrand: Product[];
};

export type Review = {
  /** sha256 of the author's user id, so the author can recognise their own review. */
  authorKey: string;
  authorName: string;
  rating: number;
  title: string;
  body: string;
  createdAt: string;
};

export type ReviewList = {
  reviews: Review[];
  avgRating: number;
  reviewCount: number;
};

export type CartLine = {
  productID: string;
  quantity: number;
  name: string;
  brandId: string;
  brandName: string;
  category: string;
  image: string | null;
  unitPriceCents: number;
  lineTotalCents: number;
  stock: number;
  issue: "over-stock" | "unavailable" | null;
};

export type Cart = {
  lines: CartLine[];
  itemCount: number;
  totalCents: number;
  canCheckout: boolean;
};

export type LineStatus = "CONFIRMED" | "FAILED" | "REJECTED";

export type CheckoutLine = {
  orderId: string;
  productID: string;
  name: string;
  brandName: string;
  quantity: number;
  unitPriceCents: number;
  status: LineStatus;
  reason?: string;
};

export type CheckoutResult = {
  checkoutId: string;
  lines: CheckoutLine[];
  totalCents: number;
};

export type OrderLine = {
  orderId: string;
  checkoutId: string;
  productID: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  status: LineStatus | "PENDING";
  reason: string | null;
  createdAt: string;
};

export type OrderGroup = {
  checkoutId: string;
  createdAt: string;
  lines: OrderLine[];
  totalCents: number;
};

export type User = {
  sub: string;
  email: string;
  name: string;
};
