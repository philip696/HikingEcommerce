"use client";

import { useRouter } from "next/navigation";

import { listingHref, SORT_OPTIONS, type ListingParams } from "@/lib/listing";

type Props = { basePath: string; params: ListingParams };

export function SortSelect({ basePath, params }: Props) {
  const router = useRouter();
  return (
    <div className="flex items-center gap-2">
      <label htmlFor="sort" className="text-sm text-muted">
        Sort by
      </label>
      <select
        id="sort"
        value={params.sort ?? "relevance"}
        onChange={(event) =>
          router.push(listingHref(basePath, params, { sort: event.target.value as ListingParams["sort"] }))
        }
        className="field w-auto min-w-48 pr-8"
      >
        {SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}
