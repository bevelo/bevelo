import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { loader, loaderDelay } from "../src/components/loader";
import type { Schedule } from "../src/components/tooltip";
import { flush } from "../src/signal";

const settle = () => flush();

afterEach(() => {
  document.body.innerHTML = "";
});

interface ManualScheduler {
  schedule: Schedule;
  jobs: { run: () => void; delay: number; cancelled: boolean }[];
}

/** The clock is a parameter, so the test moves it instead of waiting for it. */
function manualScheduler(): ManualScheduler {
  const jobs: { run: () => void; delay: number; cancelled: boolean }[] = [];
  return {
    jobs,
    schedule(run, delay) {
      const job = { run, delay, cancelled: false };
      jobs.push(job);
      return {
        cancel() {
          job.cancelled = true;
        },
      };
    },
  };
}

function mount(options: Parameters<typeof loader>[0] = {}) {
  const instance = loader(options);
  document.body.append(instance.element);
  settle();
  return instance;
}

const statusText = (element: Element): string =>
  element.querySelector("[data-slot=loader-status]")?.textContent ?? "";

describe("loaderDelay", () => {
  it("never waits a negative or unusable number", () => {
    expect(loaderDelay(300)).toBe(300);
    expect(loaderDelay(-1)).toBe(0);
    expect(loaderDelay(Number.NaN)).toBe(0);
    expect(loaderDelay(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("loader", () => {
  it("stays invisible and silent while idle", () => {
    const instance = mount();
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(instance.api.visible).toBe(false);
    expect(statusText(instance.element)).toBe("");
    expect(instance.element.querySelector("[data-slot=spinner]")).toBeNull();
  });

  it("arms the delay without painting anything yet", () => {
    const clock = manualScheduler();
    const onVisibleChange = vi.fn();
    const instance = mount({ loading: true, schedule: clock.schedule, onVisibleChange });
    settle();
    expect(instance.element.getAttribute("data-state")).toBe("waiting");
    expect(instance.api.visible).toBe(false);
    expect(statusText(instance.element)).toBe("");
    expect(clock.jobs).toHaveLength(1);
    expect(clock.jobs[0]?.delay).toBe(300);
    expect(onVisibleChange).not.toHaveBeenCalled();
  });

  it("paints the spinner and the label once the delay elapses", () => {
    const clock = manualScheduler();
    const onVisibleChange = vi.fn();
    const instance = mount({ loading: true, schedule: clock.schedule, onVisibleChange });
    settle();
    clock.jobs[0]?.run();
    settle();
    expect(instance.api.visible).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("shown");
    expect(instance.element.querySelector("[data-slot=spinner]")).not.toBeNull();
    expect(statusText(instance.element)).toContain("Loading");
    expect(instance.element.querySelector("[data-slot=loader-status]")?.getAttribute("role")).toBe(
      "status",
    );
    expect(onVisibleChange).toHaveBeenCalledWith(true);
  });

  it("calls the wait off when the work finishes during the delay", () => {
    const clock = manualScheduler();
    const onVisibleChange = vi.fn();
    const instance = mount({ loading: true, schedule: clock.schedule, onVisibleChange });
    settle();
    instance.update({ loading: false, schedule: clock.schedule, onVisibleChange });
    settle();
    expect(clock.jobs[0]?.cancelled).toBe(true);
    expect(instance.element.getAttribute("data-state")).toBe("idle");
    expect(instance.element.querySelector("[data-slot=spinner]")).toBeNull();
    expect(onVisibleChange).not.toHaveBeenCalled();
  });

  it("shows immediately when the delay is zero or unusable", () => {
    for (const delay of [0, -40, Number.NaN]) {
      const clock = manualScheduler();
      const instance = mount({ loading: true, delay, schedule: clock.schedule });
      settle();
      expect(instance.api.visible).toBe(true);
      expect(clock.jobs).toHaveLength(0);
      instance.dispose();
    }
  });

  it("cancels a pending wait when it is disposed", () => {
    const clock = manualScheduler();
    const instance = mount({ loading: true, schedule: clock.schedule });
    settle();
    instance.dispose();
    expect(clock.jobs[0]?.cancelled).toBe(true);
  });

  it("follows a size and a label change while shown", () => {
    const clock = manualScheduler();
    const instance = mount({ loading: true, size: "sm", label: "Saving", schedule: clock.schedule });
    settle();
    clock.jobs[0]?.run();
    settle();
    expect(statusText(instance.element)).toContain("Saving");
    expect(instance.element.getAttribute("data-size")).toBe("sm");
    expect(instance.element.querySelector("[data-slot=spinner]")?.getAttribute("data-size")).toBe(
      "sm",
    );
  });

  it("does not report a second appearance when a prop changes while shown", () => {
    const clock = manualScheduler();
    const onVisibleChange = vi.fn();
    const instance = mount({ loading: true, schedule: clock.schedule, onVisibleChange });
    settle();
    clock.jobs[0]?.run();
    settle();
    expect(onVisibleChange).toHaveBeenCalledTimes(1);
    instance.update({ loading: true, label: "Still saving", schedule: clock.schedule, onVisibleChange });
    settle();
    expect(onVisibleChange).toHaveBeenCalledTimes(1);
  });
});
