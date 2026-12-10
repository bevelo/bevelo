// Global singleton managers for focus, network connectivity, notifications, timers, and environment.
// Each singleton lives in its own side-effect-free module so unused managers are tree-shaken.

export type { TimeoutProvider } from "./manager/timeout";
export { environmentManager, isServer } from "./manager/environment";
export { timeoutManager } from "./manager/timeout";
export { focusManager } from "./manager/focus";
export { onlineManager } from "./manager/online";
export { notifyManager } from "./manager/notify";
