import Link from "next/link";

/** The switchback mark: a trail zig-zagging up a slope. The checkout trail reuses it. */
export function SwitchbackMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" className={className} fill="none">
      <path
        d="M5 23 H19 L9 16 H21 L12 9 H20"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="6" r="2.2" fill="currentColor" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link
      href="/"
      className="inline-flex min-h-11 items-center gap-1.5 text-[1.15rem] font-bold tracking-[-0.03em] text-ink sm:gap-2 sm:text-[1.3rem]"
    >
      <SwitchbackMark className="size-6 text-pine sm:size-7" />
      Switchback
    </Link>
  );
}
