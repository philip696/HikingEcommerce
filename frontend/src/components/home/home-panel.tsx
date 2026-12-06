import type { ReactNode } from "react";

type Props = {
  /** Anchor for the hero buttons. */
  readonly id?: string;
  readonly headingId: string;
  readonly heading: string;
  /** A link at the right of the heading, such as "See all brands". */
  readonly aside?: ReactNode;
  readonly children: ReactNode;
};

/** A home section on a readable panel over the mountain. */
export function HomePanel({ id, headingId, heading, aside, children }: Props) {
  return (
    <section id={id} aria-labelledby={headingId} className="mountain-panel flex flex-col gap-6 px-5 py-8 sm:px-10 sm:py-10">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 id={headingId} className="text-[2.25rem] leading-tight sm:text-[2.75rem]">
          {heading}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export const panelLink = "inline-flex min-h-11 items-center font-semibold text-ink underline-offset-4 hover:underline";
