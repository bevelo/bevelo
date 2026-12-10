// Shared option and section row components for Select and Combobox.
//
// Internal: not exported from any public subpath.

import { createElement, Fragment } from "react";
import type { ReactNode } from "react";
import type { IndexedOption, OptionSection } from "@bevelo/core";
import { descriptionNodes } from "./describe";
import { usePart } from "./headless";
import type { OpaqueHeadlessHandle } from "./headless";

export function OptionRow(props: {
  readonly handle: OpaqueHeadlessHandle;
  readonly entry: IndexedOption;
}): ReactNode {
  const { handle, entry } = props;
  const option = entry.option;
  const icon = usePart(
    handle,
    "icon",
    option.icon === undefined ? {} : { children: descriptionNodes([option.icon]) },
    undefined,
    { index: entry.index, scope: "item" },
  );
  const label = usePart(
    handle,
    "label",
    { children: option.label },
    undefined,
    { index: entry.index, scope: "item" },
  );
  const indicator = usePart(
    handle,
    "indicator",
    { children: "\u2713" },
    undefined,
    { index: entry.index, scope: "item" },
  );
  return usePart(
    handle,
    "option",
    { children: createElement(Fragment, null, icon, label, indicator) },
    undefined,
    { index: entry.index },
  );
}

export function OptionSectionRow(props: {
  readonly handle: OpaqueHeadlessHandle;
  readonly section: OptionSection;
  readonly index: number;
}): ReactNode {
  const { handle, section, index } = props;
  const label = usePart(
    handle,
    "label",
    { children: section.group },
    undefined,
    { index, scope: "group" },
  );
  return usePart(
    handle,
    "group",
    {
      children: createElement(
        Fragment,
        null,
        label,
        section.options.map((entry) =>
          createElement(OptionRow, { key: entry.option.value, handle, entry }),
        ),
      ),
    },
    undefined,
    { index },
  );
}

export function renderOptionSections(
  handle: OpaqueHeadlessHandle,
  sections: readonly OptionSection[],
): ReactNode {
  return sections.map((section, index) =>
    section.group === undefined
      ? section.options.map((entry) =>
          createElement(OptionRow, { key: entry.option.value, handle, entry }),
        )
      : createElement(OptionSectionRow, { key: `section:${index}`, handle, section, index }),
  );
}
