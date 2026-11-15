import type { ComponentProps } from "react";

/**
 * The wordmark: "ui" set in the page's own type, then "kit" in a ring, so the
 * lockup reads ui-kit and keeps the shape the reference gives its own mark.
 */
export function Logo({
  label,
  className,
  ...props
}: ComponentProps<"span"> & { label?: string }) {
  return (
    <span
      className={className === undefined ? "site-lockup" : "site-lockup " + className}
      {...(label === undefined
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": label })}
      {...props}
    >
      <span className="site-lockup-word">ui</span>
      <span className="site-lockup-ring">kit</span>
    </span>
  );
}
