import "@bevelo/web/elements/toast";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const toast = document.createElement("bevelo-toast");
  toast.messages = [
    {
      id: "saved",
      title: "Draft saved",
      description: "Kept locally until you publish.",
      duration: 4000,
    },
  ];
  let next = 1;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Add a toast";
  button.addEventListener("click", () => {
    toast.messages = [
      ...(toast.messages ?? []),
      { id: "queued-" + next, title: "Queued message " + next, duration: 4000 },
    ];
    next += 1;
  });
  toast.addEventListener("bevelo-dismiss", (event) => {
    const id = event.detail;
    toast.messages = (toast.messages ?? []).filter((message) => message.id !== id);
    log(root, "dismissed " + id);
  });
  root.append(button, toast);
}
