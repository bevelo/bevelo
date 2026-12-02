import "@bevelo/web/elements/select";
import { UiSelectElement } from "@bevelo/web/elements/select";
import type { SelectOptionState, SelectValueState } from "@bevelo/web/elements/select";

const members = [
  { value: "hollis", name: "Hollis Grant", email: "hollis@example.com" },
  { value: "ines", name: "Inès Moreau", email: "ines@example.com" },
  { value: "kofi", name: "Kofi Mensah", email: "kofi@example.com" },
  { value: "wren", name: "Wren Takahashi", email: "wren@example.com" },
];

function badge(label: string): HTMLElement {
  const element = document.createElement("span");
  element.dataset["slot"] = "badge";
  element.textContent = label.slice(0, 1);
  return element;
}

export function mount(root: HTMLElement) {
  const select = new UiSelectElement();
  select.label = "Reviewer";
  select.defaultValue = "hollis";
  select.options = members.map((member) => ({
    value: member.value,
    label: member.name,
    disabled: member.value === "wren",
  }));
  select.renderValue = (state: SelectValueState) => [badge(state.label), state.label];
  select.renderOption = (option, state: SelectOptionState) => {
    const stack = document.createElement("span");
    stack.dataset["slot"] = "stack";
    const hint = document.createElement("span");
    hint.dataset["slot"] = "hint";
    hint.textContent = state.disabled
      ? "Out of office"
      : (members.find((member) => member.value === option.value)?.email ?? "");
    stack.append(option.label, hint);
    const check = document.createElement("span");
    check.setAttribute("aria-hidden", "true");
    check.textContent = state.selected ? "✓" : "";
    return [badge(option.label), stack, check];
  };
  root.append(select);
}
