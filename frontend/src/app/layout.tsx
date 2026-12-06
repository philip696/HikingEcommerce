import type { Metadata, Viewport } from "next";
import { Hanken_Grotesk } from "next/font/google";
import { Suspense } from "react";

import { CategoryRow, CategoryRowFallback } from "@/components/category-row";
import { SessionProvider } from "@/components/session";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

import "./globals.css";

const hanken = Hanken_Grotesk({
  variable: "--font-hanken",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: { default: "Switchback", template: "%s | Switchback" },
  description: "A demo marketplace for hiking gear from independent brands. Payments are simulated.",
};

export const viewport: Viewport = {
  themeColor: "#eef1ee",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${hanken.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <SessionProvider>
          <SiteHeader />
          <Suspense fallback={<CategoryRowFallback />}>
            <CategoryRow />
          </Suspense>
          <main id="main" className="shell flex-1 pt-8 pb-16">
            {children}
          </main>
          <SiteFooter />
        </SessionProvider>
      </body>
    </html>
  );
}
