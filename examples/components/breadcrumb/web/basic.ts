import "@bevelo/web/elements/breadcrumb";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  const trail = document.createElement("bevelo-breadcrumb");
  trail.label = "Breadcrumb";
  trail.maxItems = 4;
  trail.items = [
    { id: "home", label: "Home", href: "#home" },
    { id: "projects", label: "Projects", href: "#projects" },
    { id: "website", label: "Website", href: "#website" },
    { id: "design", label: "Design", href: "#design" },
    { id: "header", label: "Header" },
  ];
  trail.addEventListener("bevelo-navigate", (event) => {
    const [item] = event.detail;
    log(root, "navigate to " + item.label);
  });
  root.append(trail);
}
