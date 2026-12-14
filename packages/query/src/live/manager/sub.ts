// Lightweight subscriber-lifecycle closure shared by focus and online singletons.
import { notifyEach } from "@bevelo/runtime/store";

export function createSignalSub<T, TArg = T>(
  initialSetup: (emit: (arg: TArg) => void) => (() => void) | undefined,
  onSync: (arg: TArg) => void,
) {
  let setup = initialSetup;
  let cleanup: (() => void) | undefined;
  const listeners = new Set<(value: T) => void>();
  return {
    hasActive: () => cleanup !== undefined || listeners.size > 0,
    emit: (value: T) => notifyEach(listeners, (l) => l(value)),
    setEventListener(nextSetup: (emit: (arg: TArg) => void) => (() => void) | undefined) {
      setup = nextSetup;
      cleanup?.();
      cleanup = nextSetup(onSync);
    },
    subscribe(listener: (value: T) => void, onFirst?: () => void) {
      const first = listeners.size === 0;
      listeners.add(listener);
      if (first && !cleanup) {
        onFirst?.();
        cleanup = setup(onSync);
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          cleanup?.();
          cleanup = undefined;
        }
      };
    },
  };
}
