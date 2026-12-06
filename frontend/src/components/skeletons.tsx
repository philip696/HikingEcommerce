export function GridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-6 lg:grid-cols-4" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex flex-col gap-3">
          <div className="aspect-square rounded-tile bg-surface" />
          <div className="h-3 w-1/3 rounded bg-surface" />
          <div className="h-4 w-2/3 rounded bg-surface" />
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
