// <bevelo-icon> — custom element for one icon from @bevelo/icons. With `label` it
// is an image with that name; without one it is decorative. Icons are static
// markup, so the element renders on connect and on every attribute change.
//
// @experimental — the distribution's shape may change in any minor release.

import { hasIcon, icon } from "@bevelo/icons";
import type { IconName } from "@bevelo/icons";
import { toMarkup } from "@bevelo/core";
import { elementBase, hasElementRegistry, registerElement } from "../runtime/index";

const TAG = "bevelo-icon";
const ATTRIBUTES = ["name", "size", "stroke-width", "label"] as const;

function markupFor(attributes: { name?: string | null; size?: string | null; strokeWidth?: string | null; label?: string | null }): string {
  const name = attributes.name ?? "";
  if (!hasIcon(name)) return "";
  const size = attributes.size === null || attributes.size === undefined ? undefined : Number(attributes.size);
  const strokeWidth =
    attributes.strokeWidth === null || attributes.strokeWidth === undefined ? undefined : Number(attributes.strokeWidth);
  return toMarkup(
    icon(name as IconName, {
      ...(size === undefined || Number.isNaN(size) ? {} : { size }),
      ...(strokeWidth === undefined || Number.isNaN(strokeWidth) ? {} : { strokeWidth }),
      ...(attributes.label === null || attributes.label === undefined ? {} : { label: attributes.label }),
    }),
  );
}

function escapeAttribute(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
}

class IconElement extends elementBase() {
  static readonly tag = TAG;
  static readonly observedAttributes = ATTRIBUTES;

  /** The server render: the host with its attributes and the icon's SVG inside. */
  static render(props: { name?: IconName; size?: number; strokeWidth?: number; label?: string } = {}): string {
    const attributes = {
      name: props.name ?? null,
      size: props.size === undefined ? null : String(props.size),
      strokeWidth: props.strokeWidth === undefined ? null : String(props.strokeWidth),
      label: props.label ?? null,
    };
    let out = "<" + TAG;
    if (attributes.name !== null) out += ` name="${escapeAttribute(attributes.name)}"`;
    if (attributes.size !== null) out += ` size="${attributes.size}"`;
    if (attributes.strokeWidth !== null) out += ` stroke-width="${attributes.strokeWidth}"`;
    if (attributes.label !== null) out += ` label="${escapeAttribute(attributes.label)}"`;
    return out + ">" + markupFor(attributes) + "</" + TAG + ">";
  }

  get name(): IconName | undefined {
    return (this.getAttribute("name") ?? undefined) as IconName | undefined;
  }

  set name(value: IconName | undefined) {
    if (value === undefined) this.removeAttribute("name");
    else this.setAttribute("name", value);
  }

  get label(): string | undefined {
    return this.getAttribute("label") ?? undefined;
  }

  set label(value: string | undefined) {
    if (value === undefined) this.removeAttribute("label");
    else this.setAttribute("label", value);
  }

  connectedCallback(): void {
    this.paint();
  }

  attributeChangedCallback(): void {
    if (this.isConnected) this.paint();
  }

  private paint(): void {
    this.style.display = "inline-flex";
    this.style.lineHeight = "0";
    this.innerHTML = markupFor({
      name: this.getAttribute("name"),
      size: this.getAttribute("size"),
      strokeWidth: this.getAttribute("stroke-width"),
      label: this.getAttribute("label"),
    });
  }
}

export const UiIconElement = IconElement;

if (hasElementRegistry()) {
  registerElement(TAG, UiIconElement);
}

declare global {
  interface HTMLElementTagNameMap {
    "bevelo-icon": IconElement;
  }
}
