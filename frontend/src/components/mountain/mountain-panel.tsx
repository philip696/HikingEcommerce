import type { ReactNode } from "react";

/** Readable surface for a home section over the mountain scene. */
export function MountainPanel({ children }: { readonly children: ReactNode }) {
  return <div className="mountain-panel px-5 py-8 sm:px-10 sm:py-10">{children}</div>;
}
