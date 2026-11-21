import { cn } from "cn";
import Link from "fumadocs-core/link";

// Ported from the reference docs' component-grid.tsx Card: the one card a
// docs page links with - a hairline ring on the canvas, title over a clamped
// description. Cards is the two-column grid it sits in.
function Card({
  title,
  description,
  href,
}: {
  title: string;
  description?: string | undefined;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="flex flex-col gap-1 rounded-2xl bg-background p-4 text-[15px] sm:text-sm ring-1 ring-foreground/15 outline-none transition-shadow hover:ring-foreground/15 focus-visible:ring-3 focus-visible:ring-ring/30 dark:bg-foreground/[0.03] dark:ring-foreground/10 dark:hover:ring-foreground/20"
    >
      <span className="font-medium text-foreground">{title}</span>
      {description && (
        <span className="leading-relaxed text-subtle sm:line-clamp-2">
          {description}
        </span>
      )}
    </Link>
  );
}

function Cards({ children }: { children: React.ReactNode }) {
  return <div className="my-6 grid gap-3 sm:grid-cols-2">{children}</div>;
}

export { Card, Cards };
