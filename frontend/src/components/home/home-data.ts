import { cache } from "react";

import { api } from "@/lib/api";

/** One brands request per render, shared by the brand tiles and the product tiles. */
export const loadBrands = cache(async () => (await api.listBrands()).brands);
