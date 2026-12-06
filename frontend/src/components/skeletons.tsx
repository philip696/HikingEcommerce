/** One text line of the given height, with a bar inside it, so it keeps the real line's height. */
function Line({ height, width }: { height: string; width: string }) {
  return (
    <div className={`${height} py-1`}>
      <div className={`h-full ${width} rounded bg-ink/[0.07]`} />
    </div>
  );
}

/** Placeholder tiles with the same image box and text lines as a product tile. */
export function GridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-4" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <div className="aspect-square rounded-tile bg-ink/[0.07]" />
          <div className="flex flex-col gap-0.5">
            <Line height="h-5" width="w-1/3" />
            <Line height="h-6" width="w-3/4" />
            <Line height="h-6" width="w-1/4" />
            <Line height="h-5" width="w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-busy="true">
      <span className="sr-only">Loading</span>
      <div className="h-9 w-1/3 rounded-lg bg-surface" />
      <GridSkeleton />
    </div>
  );
}
