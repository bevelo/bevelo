// Which element inside a field the field's label names. Every adapter's part
// renderer asks this of each part it renders under a field, so the rule lives
// here once and stays apart from the field primitive: a component that never
// renders a field must not bundle one.
//
// Internal module: not a public subpath.

import type { PrimitiveFieldApi } from "./field";

/** The roles a field's label names: a field control, or the group a composite control is. A checkbox, radio or switch carries a label of its own. */
const FIELD_NAMED_ROLES = /* @__PURE__ */ new Set([
  "textbox",
  "searchbox",
  "combobox",
  "listbox",
  "slider",
  "spinbutton",
  "radiogroup",
  "group",
]);
const FIELD_UNNAMED_INPUT_TYPES = /* @__PURE__ */ new Set(["hidden", "checkbox", "radio", "file", "button", "submit", "reset", "image"]);

function namedByField(attrs: Readonly<Record<string, unknown>>, tag: string): boolean {
  const hidden = attrs["hidden"];
  const ariaHidden = attrs["aria-hidden"];
  if (ariaHidden === "true" || ariaHidden === true || hidden === true || hidden === "") {
    return false;
  }
  const role = attrs["role"];
  if (typeof role === "string") {
    return FIELD_NAMED_ROLES.has(role);
  }
  if (tag === "textarea" || tag === "select") {
    return true;
  }
  return tag === "input" && !FIELD_UNNAMED_INPUT_TYPES.has(String(attrs["type"] ?? "text"));
}

function blank(value: unknown): boolean {
  return typeof value !== "string" || value === "";
}

/** The naming attributes `fieldLinks` adds. */
export type FieldLinks = { "aria-labelledby"?: string; "aria-describedby"?: string };

/**
 * The attributes that tie one element inside a field to it: a control or
 * composite group with no name of its own is named by the field's label and
 * described by its hint and error. The label's `for` cannot do this: the
 * control keeps the id its primitive gave it, and a non-native role is not
 * labelable. Returns only the attributes to add; the element's own win.
 */
export function fieldLinks(
  tag: string,
  attrs: Readonly<Record<string, unknown>>,
  field: Pick<PrimitiveFieldApi, "labelId" | "describedBy">,
): FieldLinks {
  if (!namedByField(attrs, tag)) {
    return {};
  }
  const links: FieldLinks = {};
  if (blank(attrs["aria-label"]) && blank(attrs["aria-labelledby"])) {
    links["aria-labelledby"] = field.labelId();
  }
  const describedBy = field.describedBy();
  const own = attrs["aria-describedby"];
  if (describedBy !== "" && own === undefined) {
    links["aria-describedby"] = describedBy;
  } else if (describedBy !== "" && typeof own === "string" && own !== "") {
    // A control that describes itself, like a date picker's format hint, keeps that and gains the field's.
    const ids = own.split(/\s+/);
    const added = describedBy.split(" ").filter((id) => !ids.includes(id));
    if (added.length > 0) {
      links["aria-describedby"] = [...ids, ...added].join(" ");
    }
  }
  return links;
}
