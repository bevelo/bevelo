import { NativeSelect } from "@bevelo/react";
import type { ComponentDoc } from "../types";

export const doc: ComponentDoc = {
  name: "native-select",
  title: "Native select",
  description:
    "A platform select element with the kit's styling. It chooses the native control on purpose: on a phone that is the OS picker, on a desktop it is the familiar dropdown, and assistive technology already knows what it is.",
  notes: [
    "This is a real <select>. The OS owns the popup, so none of the kit's popup, focus-trap or type-ahead behaviour applies — and none of it needs to, because the platform's is correct and faster.",
    "Use Select, Combobox or Command when the options need rendering (icons, descriptions, grouping with headers) or when the list is long enough to need filtering. Use this when the options are plain text and the platform's picker is fine.",
    "label names the field. A placeholder is the disabled first option, so an unanswered required field reads as its placeholder rather than as option one.",
    "invalid writes aria-invalid and data-invalid; required adds the native attribute, so the browser's own validation message is what the user sees.",
    "options is a list of { value, label, disabled? }. A disabled option stays visible and announced, which is how a host explains why a choice is unavailable.",
  ],
  examples: [
    {
      id: "native-select-basic",
      title: "A plain choice",
      description:
        "Three text options and a label. The popup is the platform's, so it behaves exactly as the OS does on every device.",
      render() {
        return (
          <NativeSelect
            label="Visibility"
            defaultValue="workspace"
            options={[
              { value: "private", label: "Private" },
              { value: "workspace", label: "Workspace" },
              { value: "public", label: "Public link" },
            ]}
          />
        );
      },
    },
    {
      id: "native-select-placeholder",
      title: "With a placeholder",
      description:
        "An unanswered field. The placeholder is a disabled first option, so it cannot be chosen back once the user has picked something.",
      render() {
        return (
          <NativeSelect
            label="Team"
            placeholder="Choose a team"
            options={[
              { value: "design", label: "Design" },
              { value: "eng", label: "Engineering" },
              { value: "ops", label: "Operations" },
            ]}
          />
        );
      },
    },
    {
      id: "native-select-disabled-option",
      title: "A disabled option",
      description:
        "One option is unavailable and says so in the list rather than being removed. A vanished choice is the failure mode that makes users retry a form.",
      render() {
        return (
          <NativeSelect
            label="Plan"
            defaultValue="pro"
            invalid
            options={[
              { value: "free", label: "Free" },
              { value: "pro", label: "Pro" },
              { value: "enterprise", label: "Enterprise (contact sales)", disabled: true },
            ]}
          />
        );
      },
    },
  ],
};
