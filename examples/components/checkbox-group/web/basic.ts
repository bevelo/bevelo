import "@bevelo/web/elements/checkbox-group";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const group = document.createElement("ui-checkbox-group");
  group.label = "Notifications";
  group.setAttribute("name", "notify");
  group.items = [
    { id: "email", label: "Email" },
    { id: "sms", label: "Text message" },
    { id: "push", label: "Push" },
  ];
  group.defaultValue = ["email"];
  group.addEventListener("ui-change", (event) => log(root, "checked: " + event.detail.join(", ")));
  root.append(group);
}
