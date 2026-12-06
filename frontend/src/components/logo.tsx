import Link from "next/link";

/** The crater mark path: a mountain with a dip in the summit, in a 32 by 28 box. */
export const CRATER_PATH = "M3 25 L11 9 L15 15 L19 15 L23 9 L29 25";

/** The Rinjani crater mark, a single ink stroke. */
export function CraterMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 28" aria-hidden="true" className={className} fill="none">
      <path d={CRATER_PATH} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Crater mark and the "Rinjani" wordmark in the serif, linking home. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/"
      className={`inline-flex min-h-11 shrink-0 items-center gap-2 font-serif text-[1.75rem] leading-none tracking-[-0.02em] text-ink sm:text-[2rem] ${className}`}
    >
      <CraterMark className="h-7 w-8 text-ink" />
      Rinjani
    </Link>
  );
}
