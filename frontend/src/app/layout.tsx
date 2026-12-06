import type { Metadata, Viewport } from "next";
import { Instrument_Sans, Instrument_Serif } from "next/font/google";
import { Suspense } from "react";

import { CategoryRow, CategoryRowFallback, MenuCategoryLinks } from "@/components/category-row";
import { SessionProvider } from "@/components/session";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

import "./globals.css";

// display: swap with next/font's metric-matched fallback, so text shows at once without a shift.
const sans = Instrument_Sans({
  variable: "--font-instrument-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
});

const serif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
  display: "swap",
});

const DESCRIPTION = "Technical outerwear and trail gear from the brands that earned their ridge.";

export const metadata: Metadata = {
  title: { default: "Rinjani", template: "%s | Rinjani" },
  description: DESCRIPTION,
  applicationName: "Rinjani",
  openGraph: {
    type: "website",
    siteName: "Rinjani",
    title: "Rinjani",
    description: DESCRIPTION,
  },
  twitter: { card: "summary", title: "Rinjani", description: DESCRIPTION },
};

export const viewport: Viewport = {
  themeColor: "#e9e4da",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only z-50 rounded-full bg-ink px-5 py-3 font-semibold text-surface focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <SessionProvider>
          <SiteHeader
            menuCategories={
              <Suspense fallback={null}>
                <MenuCategoryLinks />
              </Suspense>
            }
          />
          <Suspense fallback={<CategoryRowFallback />}>
            <CategoryRow />
          </Suspense>
          <main id="main" tabIndex={-1} className="shell flex-1 pt-8 pb-16 focus:outline-none">
            {children}
          </main>
          <SiteFooter />
        </SessionProvider>
      </body>
    </html>
  );
}
