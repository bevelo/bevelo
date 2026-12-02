import "@bevelo/web/elements/mention-menu";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const editor = document.createElement("bevelo-mention-menu");
  editor.label = "Comment";
  editor.placeholder = "Type @ to mention someone";
  editor.items = [
    { id: "ada", label: "Ada Lovelace", description: "@ada" },
    { id: "grace", label: "Grace Hopper", description: "@grace" },
    { id: "alan", label: "Alan Turing", description: "@alan" },
  ];
  editor.addEventListener("bevelo-select", (event) => log(root, "mentioned " + event.detail.item.label));
  root.append(editor);
}
