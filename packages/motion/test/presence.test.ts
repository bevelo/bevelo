import { describe, expect, it } from "vite-plus/test";
import { createPresence } from "../src/presence";
import { createTestDriver } from "./driver";

describe("createPresence", () => {
  it("starts exited and unmounted", () => {
    const presence = createPresence({ driver: createTestDriver(), duration: 100 });
    expect(presence.phase).toBe("exited");
    expect(presence.present).toBe(false);
  });

  it("enters: mounted immediately, entered only when the motion ends", () => {
    const driver = createTestDriver();
    const presence = createPresence({ driver, duration: 100 });

    presence.set(true);
    expect(presence.phase).toBe("entering");
    expect(presence.present).toBe(true);

    driver.scheduler.advance(99);
    expect(presence.phase).toBe("entering");
    expect(presence.present).toBe(true);

    driver.scheduler.advance(1);
    expect(presence.phase).toBe("entered");
    expect(presence.present).toBe(true);
  });

  it("exits: stays mounted while exiting, unmounts at the end", () => {
    const driver = createTestDriver();
    const presence = createPresence({ driver, duration: 100 });

    presence.set(true);
    driver.scheduler.advance(100);
    expect(presence.phase).toBe("entered");

    presence.set(false);
    expect(presence.phase).toBe("exiting");
    expect(presence.present).toBe(true);

    driver.scheduler.advance(99);
    expect(presence.phase).toBe("exiting");
    expect(presence.present).toBe(true);

    driver.scheduler.advance(1);
    expect(presence.phase).toBe("exited");
    expect(presence.present).toBe(false);
  });

  it("is idempotent: a repeated set for the current target does not restart", () => {
    const driver = createTestDriver();
    const presence = createPresence({ driver, duration: 100 });

    presence.set(true);
    driver.scheduler.advance(48);
    presence.set(true);
    driver.scheduler.advance(52);
    expect(presence.phase).toBe("entered");

    presence.set(false);
    driver.scheduler.advance(48);
    presence.set(false);
    driver.scheduler.advance(52);
    expect(presence.phase).toBe("exited");
    expect(presence.present).toBe(false);
  });

  it("reverses from the current position instead of restarting", () => {
    const driver = createTestDriver();
    const presence = createPresence({ driver, duration: 100 });

    presence.set(true);
    driver.scheduler.advance(48);
    expect(presence.phase).toBe("entering");

    // 48% in, so the exit to 0 takes 48ms, not a fresh 100ms.
    presence.set(false);
    expect(presence.phase).toBe("exiting");
    expect(presence.present).toBe(true);

    driver.scheduler.advance(24);
    expect(presence.phase).toBe("exiting");
    expect(presence.present).toBe(true);

    driver.scheduler.advance(24);
    expect(presence.phase).toBe("exited");
    expect(presence.present).toBe(false);
  });

  it("reverses an exit back into an enter", () => {
    const driver = createTestDriver();
    const presence = createPresence({ driver, duration: 100 });

    presence.set(true);
    driver.scheduler.advance(100);
    presence.set(false);
    driver.scheduler.advance(48);
    expect(presence.phase).toBe("exiting");

    presence.set(true);
    expect(presence.phase).toBe("entering");
    expect(presence.present).toBe(true);

    driver.scheduler.advance(24);
    expect(presence.phase).toBe("entering");
    driver.scheduler.advance(24);
    expect(presence.phase).toBe("entered");
    expect(presence.present).toBe(true);
  });

  it("exits immediately when the enter never produced a frame", () => {
    const driver = createTestDriver();
    const presence = createPresence({ driver, duration: 100 });
    presence.set(true);
    presence.set(false);
    expect(presence.phase).toBe("exited");
    expect(presence.present).toBe(false);
  });

  it("uses the per-direction duration overrides", () => {
    const driver = createTestDriver();
    const presence = createPresence({ driver, duration: 100, enter: 40, exit: 60 });

    presence.set(true);
    driver.scheduler.advance(40);
    expect(presence.phase).toBe("entered");

    presence.set(false);
    driver.scheduler.advance(59);
    expect(presence.phase).toBe("exiting");
    driver.scheduler.advance(1);
    expect(presence.phase).toBe("exited");
  });

  it("completes instantly under reduced motion", () => {
    const driver = createTestDriver(true);
    const presence = createPresence({ driver, duration: 500 });

    presence.set(true);
    expect(presence.phase).toBe("entered");
    expect(presence.present).toBe(true);

    presence.set(false);
    expect(presence.phase).toBe("exited");
    expect(presence.present).toBe(false);
  });

  it("dispose() unmounts, stops the motion and ignores later sets", () => {
    const driver = createTestDriver();
    const presence = createPresence({ driver, duration: 100 });

    presence.set(true);
    driver.scheduler.advance(48);
    presence.dispose();
    expect(presence.phase).toBe("exited");
    expect(presence.present).toBe(false);

    driver.scheduler.advance(200);
    expect(presence.phase).toBe("exited");
    expect(presence.present).toBe(false);

    presence.set(true);
    expect(presence.phase).toBe("exited");
    expect(presence.present).toBe(false);
  });

  it("dispose() is idempotent and safe before any motion", () => {
    const presence = createPresence({ driver: createTestDriver(), duration: 100 });
    expect(() => {
      presence.dispose();
      presence.dispose();
    }).not.toThrow();
    expect(presence.present).toBe(false);
  });

  it("rejects a negative duration", () => {
    expect(() => createPresence({ driver: createTestDriver(), duration: -1 })).toThrow(
      RangeError,
    );
    expect(() =>
      createPresence({ driver: createTestDriver(), duration: 100, exit: Number.NaN }),
    ).toThrow(RangeError);
  });
});
