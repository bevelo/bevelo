import "@bevelo/web/elements/sidebar";
import { log } from "../../../mount/web-log";

export function mount(root: HTMLElement) {
  root.innerHTML =
    '<button type="button">Toggle sidebar</button>' +
    '<bevelo-sidebar label="Main navigation" collapsible="icon">' +
    '<a href="#inbox">Inbox</a><a href="#drafts">Drafts</a><a href="#sent">Sent</a>' +
    "</bevelo-sidebar>";
  const sidebar = root.querySelector("bevelo-sidebar");
  root.querySelector("button")?.addEventListener("click", () => sidebar?.api.toggle?.());
  sidebar?.addEventListener("bevelo-open-change", (event) => log(root, event.detail ? "expanded" : "collapsed"));
}
