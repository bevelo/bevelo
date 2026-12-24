import type { Locator } from "playwright/test";

/**
 * Motion seen from inside the page. An exit lasts a few hundred milliseconds and a call from
 * the test can take longer than that on a loaded machine, so a test that asks "is it exiting
 * now?" may find it over. These watch every frame instead, and are read once it has ended.
 */

export interface Exit {
  /** A frame showed the element, marked as exiting, with its motion running. */
  readonly painted: boolean;
  /** Every transition of the exit ran to its end; none was cut short. */
  readonly finished: boolean;
}

export const PLAYED_OUT: Exit = { painted: true, finished: true };

/** Watches one element from now on. Call the result once the element has gone or come to rest. */
export async function watchExit(target: Locator, exiting = "[data-ending-style]"): Promise<() => Promise<Exit>> {
  const watch = await target.evaluateHandle((el, exiting) => {
    const seen = { painted: false, ended: 0, cut: 0, stopped: false };
    const count = (event: Event): void => {
      if (event.target === el) seen[event.type === "transitionend" ? "ended" : "cut"]++;
    };
    el.addEventListener("transitionend", count);
    el.addEventListener("transitioncancel", count);
    const tick = (): void => {
      if (el.matches(exiting) && el.checkVisibility() && el.getAnimations().some((motion) => motion.playState === "running" && motion.timeline === document.timeline)) seen.painted = true;
      if (!seen.stopped) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    return seen;
  }, exiting);
  return () =>
    watch.evaluate((seen) => {
      // The motion can be read while it is still being waited for, so only a frame that showed it ends the watch.
      seen.stopped = seen.painted;
      return { painted: seen.painted, finished: seen.ended > 0 && seen.cut === 0 };
    });
}

/**
 * Runs `act` in the page on the first frame `target` is exiting with its motion running, while
 * `close` closes it, so the act lands inside the exit however slow the test's own calls are.
 */
export async function duringExit(target: Locator, close: () => Promise<unknown>, act: (el: Element) => void, exiting = "[data-ending-style]"): Promise<void> {
  const acted = await target.evaluateHandle(
    (el, { exiting, act }) => {
      const run = new Function(`return (${act})`)() as (el: Element) => void;
      const state = { done: new Promise<void>((resolve) => {
        const tick = (): void => {
          if (el.matches(exiting) && el.getAnimations().length > 0) {
            run(el);
            resolve();
          } else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }) };
      return state;
    },
    { exiting, act: act.toString() },
  );
  await close();
  await acted.evaluate((state) => state.done);
}
