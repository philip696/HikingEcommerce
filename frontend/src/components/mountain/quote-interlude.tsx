"use client";

// A full-viewport pause in the page with one quote. The quote shows by a plain
// opacity change while its spacer is in view.

import { useEffect, useRef, useState } from "react";

import type { Quote } from "./config";

type Props = { readonly quote: Quote };

export function QuoteInterlude({ quote }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), {
      threshold: 0.35,
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-quote-interlude
      className="flex min-h-svh items-start pt-[12svh]"
    >
      <figure
        className={`mountain-panel max-w-3xl px-6 py-8 transition-opacity duration-700 motion-reduce:transition-none sm:px-12 sm:py-12 ${visible ? "opacity-100" : "opacity-0"}`}
      >
        <blockquote>
          <p className="max-w-[22ch] text-[2rem] leading-[1.12] font-semibold tracking-[-0.02em] text-balance sm:text-[2.5rem] lg:text-[3.5rem]">
            &ldquo;{quote.text}&rdquo;
          </p>
        </blockquote>
        <figcaption className="mt-5 text-muted">{quote.attribution}</figcaption>
      </figure>
    </div>
  );
}
