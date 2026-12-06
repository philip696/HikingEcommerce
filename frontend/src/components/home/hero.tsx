// The first screen: one job, search or start shopping. The text sits on a
// panel so it reads over any sky; the hiker stands right of it on desktop and
// below it on phones.

export function Hero() {
  return (
    <section
      aria-labelledby="hero-heading"
      className="flex min-h-[calc(100svh-var(--header-height)-6rem)] flex-col justify-start md:justify-center"
    >
      <div className="mountain-panel max-w-[40rem] px-6 py-8 sm:px-10 sm:py-12">
        <h1 id="hero-heading" className="text-[3.5rem] leading-[0.98] sm:text-[5rem] lg:text-[6.75rem]">
          Built for the climb
        </h1>
        <p className="mt-5 max-w-md text-lg text-muted">
          Technical outerwear and trail gear from the brands that earned their ridge.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <a href="#popular" className="btn btn-primary">
            Shop the collection
          </a>
          <a href="#brands" className="btn btn-quiet">
            Shop by brand
          </a>
        </div>
      </div>
    </section>
  );
}
