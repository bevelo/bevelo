import "@bevelo/web/elements/checkbox-group";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const group = document.createElement("bevelo-checkbox-group");
  group.label = "Notifications";
  group.setAttribute("name", "notify");
  group.items = [
    { id: "email", label: "Email" },
    { id: "sms", label: "Text message" },
    { id: "push", label: "Push" },
  ];
  group.defaultValue = ["email"];
  group.addEventListener("bevelo-change", (event) => log(root, "checked: " + event.detail.join(", ")));
  root.append(group);
}
