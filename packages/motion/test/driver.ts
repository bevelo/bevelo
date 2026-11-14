import type { Driver } from "../src/animate";
import { createManualScheduler, type ManualScheduler } from "../src/clock";

/**
 * A driver for tests: time only moves when the test advances it, and the
 * reduce-motion flag can be flipped between cases.
 */
export interface TestDriver extends Driver {
  readonly scheduler: ManualScheduler;
  reducedMotion(): boolean;
  setReducedMotion(value: boolean): void;
}

export function createTestDriver(reducedMotion = false): TestDriver {
  const scheduler = createManualScheduler();
  let reduced = reducedMotion;
  return {
    scheduler,
    reducedMotion: () => reduced,
    setReducedMotion(value: boolean) {
      reduced = value;
    },
  };
}
