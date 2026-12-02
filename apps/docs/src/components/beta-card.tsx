// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import { ArrowUpRightIcon } from "lucide-react";

// Reads like the column around it: a hairline, then the notice.
function BetaCard({ className }: { className?: string }) {
  return (
    <div className={className}>
      <div className="mb-4 h-px bg-foreground/10" />
      <p className="text-[13px] leading-5 text-balance text-subtle">
        Bevelo is pre-1.0, so some APIs may still change.{" "}
        <a
          href="/docs/changelog"
          className="inline-flex items-center gap-1 rounded-sm font-medium whitespace-nowrap text-foreground underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          Learn more
          <ArrowUpRightIcon aria-hidden className="size-3.5" />
        </a>
      </p>
    </div>
  );
}

export { BetaCard };
