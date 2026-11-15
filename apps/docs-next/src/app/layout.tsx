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

const DESCRIPTION =
  "A component kit with its own kernel: a signal graph, a state machine runtime, a description renderer and a platform layer, with motion, drag and drop, virtualisation and dates as packages of their own.";

export const metadata: Metadata = {
  title: { default: "ui-kit", template: "%s · ui-kit" },
  description: DESCRIPTION,
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={GeistSans.variable + " " + GeistMono.variable}
      suppressHydrationWarning
    >
      <body className="flex min-h-dvh flex-col">
        <RootProvider>{children}</RootProvider>
      </body>
    </html>
  );
}
