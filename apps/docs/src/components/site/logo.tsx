import type { ComponentProps } from "react";

/**
 * The Bevelo brand mark and wordmark: a chamfered Swiss lowercase b paired with
 * a 45-degree corner bevel shard.
 */
export function Logo({
  label,
  className,
  ...props
}: ComponentProps<"span"> & { label?: string }) {
  return (
    <span
      className={
        className === undefined
          ? "inline-flex items-center gap-2 font-semibold tracking-tight text-foreground"
          : "inline-flex items-center gap-2 font-semibold tracking-tight text-foreground " + className
      }
      {...(label === undefined
        ? { "aria-hidden": true }
        : { role: "img", "aria-label": label })}
      {...props}
    >
      <svg
        aria-hidden
        viewBox="0 0 64 64"
        width="22"
        height="22"
        fill="currentColor"
        className="shrink-0"
      >
        <path
          fillRule="evenodd"
          d="M17 12 H26 V26 H40 L48 34 V44 L40 52 H17 Z M26 33 V45 H37 L40 42 V36 L37 33 Z"
        />
        <path fillOpacity="0.45" d="M38 12 H48 V22 Z" />
      </svg>
      <span className="text-[17px] leading-none">bevelo</span>
    </span>
  );
}
