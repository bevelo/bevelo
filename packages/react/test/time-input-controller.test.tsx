// The time input's controller, on the segmented shape a host uses it with.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { TimeInput, createTimeInputController } from "../src/time-input";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement | undefined;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("time input controller", () => {
  it("reads and writes the mounted time", () => {
    container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const controller = createTimeInputController();
    act(() => {
      root.render(
        createElement(TimeInput, {
          defaultValue: "14:30",
          controller,
          label: "Departure",
        }),
      );
    });

    expect(controller.getValue()).toBe("14:30");
    act(() => {
      expect(controller.setValue("09:05")).toBe(true);
    });
    expect(controller.getValue()).toBe("09:05");
    act(() => {
      expect(controller.clear()).toBe(true);
    });
    expect(controller.getValue()).toBeNull();

    act(() => root.unmount());
    container.remove();
    container = undefined;
  });
});
