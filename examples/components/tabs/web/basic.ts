import "@bevelo/web/elements/tabs";
import { UiTabsElement } from "@bevelo/web/elements/tabs";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const tabs = new UiTabsElement();
  tabs.label = "Account";
  tabs.defaultValue = "profile";
  tabs.items = [
    {
      value: "profile",
      label: "Profile",
      content: [
        {
          tag: "p",
          children: ["Your name, email and avatar, shown wherever you comment."],
        },
      ],
    },
    {
      value: "notifications",
      label: "Notifications",
      content: [
        {
          tag: "p",
          children: ["Digest mail is on; mentions are sent immediately."],
        },
      ],
    },
    {
      value: "billing",
      label: "Billing",
      content: [
        { tag: "p", children: ["Three seats are in use."] },
        {
          tag: "ul",
          children: [
            { tag: "li", children: ["ana@example.com"] },
            { tag: "li", children: ["bas@example.com"] },
          ],
        },
      ],
    },
  ];
  tabs.addEventListener("bevelo-change", (event) => {
    log(root, "value: " + String((event as CustomEvent).detail));
  });
  root.append(tabs);
}
