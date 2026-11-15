import { SiteHeader } from "@/components/site/site-header";
import { SiteMobileBar } from "@/components/site/site-mobile-bar";
import { SITE_DESCRIPTION } from "@/lib/site";
import { RootProvider } from "fumadocs-ui/provider/next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import type { ReactNode } from "react";
// The kit's tokens and base layer first, then the examples' layout classes, then
// this app's chrome and Tailwind on top.
import "@ui-kit/styles/index.css";
import "@ui-kit/examples/styles.css";
import "./global.css";

export const metadata: Metadata = {
  // The docs app has no production origin of its own yet; a deployment sets
  // this so the Open Graph URLs are absolute, and the dev port is the fallback
  // Next uses for metadata that needs one.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:5321"),
  title: { default: "ui-kit", template: "%s · ui-kit" },
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "ui-kit",
    title: "ui-kit",
    description: SITE_DESCRIPTION,
  },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={GeistSans.variable + " " + GeistMono.variable}
      suppressHydrationWarning
    >
      <body className="site-body">
        <RootProvider>
          <SiteHeader />
          <SiteMobileBar />
          {children}
        </RootProvider>
      </body>
    </html>
  );
}
