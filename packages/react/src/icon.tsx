/**
 * @stable
 */
import { icon } from "@bevelo/icons";
import type { IconName, IconOptions } from "@bevelo/icons";
import { createElement } from "react";

/**
 * An icon as a React element.
 *
 * The icon set is description data, which is what lets a non-React adapter use the
 * same icons. React cannot put a description object into JSX children, so this
 * renders the description the set already produced: the markup is our own static
 * data (never host or user text), which is why serialising it is safe here and a
 * string of path data is not a place a sanitizer is needed.
 */
export interface IconProps extends Omit<IconOptions, "label"> {
  name: IconName;
  /** A label turns the icon into an image with a name; without one it is decorative. */
  label?: string;
  className?: string;
}

export function Icon({ name, size, strokeWidth, label, className }: IconProps) {
  const description = icon(name, { ...(size === undefined ? {} : { size }), ...(strokeWidth === undefined ? {} : { strokeWidth }), ...(label === undefined ? {} : { label }) });
  const attributes = { ...description.attrs, ...(className === undefined ? {} : { class: className }) };
  const markup = toMarkup(description.tag, attributes, description.children ?? []);
  return createElement("span", {
    "data-icon": name,
    style: { display: "inline-flex", lineHeight: 0 },
    dangerouslySetInnerHTML: { __html: markup },
  });
}

/** Serialises a description the icon set built; attributes are our own strings. */
function toMarkup(tag: string, attrs: Record<string, unknown>, children: readonly unknown[]): string {
  const attributes = Object.entries(attrs)
    .filter(([, value]) => value !== undefined && value !== false && value !== null)
    .map(([key, value]) => `${key}="${String(value).replace(/"/g, "&quot;")}"`)
    .join(" ");
  const inner = children
    .map((child) =>
      typeof child === "string" || typeof child === "number"
        ? String(child)
        : child !== null && typeof child === "object" && "tag" in child
          ? toMarkup((child as { tag: string }).tag, ((child as { attrs?: Record<string, unknown> }).attrs ?? {}), ((child as { children?: readonly unknown[] }).children ?? []))
          : "",
    )
    .join("");
  return `<${tag}${attributes === "" ? "" : " " + attributes}>${inner}</${tag}>`;
}
