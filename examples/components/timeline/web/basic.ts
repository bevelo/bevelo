import "@bevelo/web/elements/timeline";

export function mount(root: HTMLElement) {
  const timeline = document.createElement("bevelo-timeline");
  timeline.label = "Deployment";
  timeline.items = [
    { id: "build", title: "Build", status: "complete", time: "10:02" },
    { id: "test", title: "Tests", status: "complete", description: "412 passed", time: "10:06" },
    { id: "deploy", title: "Deploy", status: "active", time: "10:09" },
    { id: "verify", title: "Smoke checks" },
  ];
  root.append(timeline);
}
