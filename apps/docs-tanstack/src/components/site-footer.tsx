import { ThemeToggle } from "@/components/theme-toggle";

function SiteFooter() {
  return (
    <footer className="container">
      <div aria-hidden="true" className="relative h-px">
        <span className="absolute inset-x-0 top-0 h-px bg-[color-mix(in_oklab,var(--foreground)_30%,var(--canvas))] [[data-docs]~footer_&]:bg-foreground/[0.06]" />
      </div>
      <div className="flex items-center justify-between gap-4 py-8">
        <p className="hidden text-[13px] text-subtle sm:block">
          The{" "}
          <a
            href="https://github.com/ui-kit/ui-kit"
            target="_blank"
            rel="noreferrer"
            className="text-foreground underline decoration-foreground/25 underline-offset-[3px] transition-colors hover:decoration-foreground"
          >
            source code
          </a>{" "}
          is available on GitHub.
        </p>
        <ThemeToggle />
      </div>
    </footer>
  );
}

export { SiteFooter };
