import { createApp, type Component } from "vue";

// One Vue app per example, mounted into the preview's host element. The
// examples carry their own state and their own log line, so the mount is the
// whole contract: no context, no app-level config beyond what the SFC asks.
export function mount(module: { default: Component }, host: HTMLElement) {
  const app = createApp(module.default);
  app.mount(host);
  return () => app.unmount();
}
