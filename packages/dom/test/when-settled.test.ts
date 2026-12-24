// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { whenSettled } from "../src/platform";

/** An animation the test moves by hand; `finished` settles only when it says so. */
function motion(patch: Partial<Record<"endTime" | "playState", unknown>> = {}) {
  let finish = (): void => {};
  const animation = {
    currentTime: 0,
    playState: patch.playState ?? "running",
    playbackRate: 1,
    effect: { getComputedTiming: () => ({ endTime: patch.endTime ?? 200 }) },
    finished: new Promise<void>((resolve) => (finish = resolve)),
  };
  return { animation, finish: () => finish() };
}

function exit(...animations: unknown[]) {
  const el = document.createElement("div");
  document.body.append(el);
  Object.defineProperty(el, "getAnimations", { value: () => animations });
  const done = vi.fn();
  whenSettled(el, done, { reducedMotion: false, timeout: 200 });
  return done;
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

it("waits for a motion that runs behind, however late", async () => {
  const { animation, finish } = motion();
  const done = exit(animation);
  // A quarter of its speed: 200ms of motion over 800ms.
  while (animation.currentTime < 200) {
    animation.currentTime += 4;
    await vi.advanceTimersByTimeAsync(16);
    expect(done).not.toHaveBeenCalled();
  }
  finish();
  await vi.advanceTimersByTimeAsync(0);
  expect(done).toHaveBeenCalledTimes(1);
});

it.each([
  ["stuck", motion()],
  ["paused", motion({ playState: "paused" })],
  ["endless", motion({ endTime: Infinity })],
])("does not wait forever for a %s motion", async (_name, { animation }) => {
  const done = exit(animation);
  await vi.advanceTimersByTimeAsync(1000);
  expect(done).toHaveBeenCalledTimes(1);
});

it("does not hold a hidden page's layer for frames that never come", async () => {
  const { animation } = motion();
  const done = exit(animation);
  await vi.advanceTimersByTimeAsync(100);
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
  await vi.advanceTimersByTimeAsync(200);
  expect(done).toHaveBeenCalledTimes(1);
  visibility.mockRestore();
});
