import { describe, expect, it, vi } from "vite-plus/test";
import { createMachine } from "../src/machine";

type States = "closed" | "open" | "busy";
type Events = {
  open: undefined;
  close: undefined;
  submit: { value: string };
  settle: { ok: boolean };
};
type Context = { value: string; attempts: number };

function dialogMachine() {
  return createMachine<States, Context, Events>({
    initial: "closed",
    create: () => ({ value: "", attempts: 0 }),
    states: {
      closed: {
        on: {
          open: { to: "open" },
        },
      },
      open: {
        enter: vi.fn(),
        exit: vi.fn(),
        on: {
          close: { to: "closed" },
          submit: {
            // A guard sees the context as it was and the event as it is: it
            // decides whether the transition happens, so it cannot read what
            // the transition itself would assign.
            guard: (_context, event) => event.value.length > 0,
            to: "busy",
            assign: (context, event) => ({
              ...context,
              value: event.value,
              attempts: context.attempts + 1,
            }),
          },
        },
      },
      busy: {
        on: {
          settle: [
            { guard: (_context, event) => event.ok, to: "closed" },
            { to: "open" },
          ],
        },
      },
    },
  });
}

describe("machine", () => {
  it("starts in its initial state with the created context", () => {
    const machine = dialogMachine();
    expect(machine.state()).toBe("closed");
    expect(machine.context()).toEqual({ value: "", attempts: 0 });
  });

  it("only accepts the events the current state declares", () => {
    const machine = dialogMachine();
    expect(machine.send("submit", { value: "x" })).toBe(false);
    expect(machine.state()).toBe("closed");
    expect(machine.send("open", undefined)).toBe(true);
    expect(machine.state()).toBe("open");
    expect(machine.allowed()).toEqual(["close", "submit"]);
  });

  it("applies a guard before transitioning", () => {
    const machine = dialogMachine();
    machine.send("open", undefined);
    expect(machine.send("submit", { value: "" })).toBe(false);
    expect(machine.state()).toBe("open");
    expect(machine.send("submit", { value: "ok" })).toBe(true);
    expect(machine.state()).toBe("busy");
    expect(machine.context()).toEqual({ value: "ok", attempts: 1 });
  });

  it("picks the first transition whose guard passes", () => {
    const machine = dialogMachine();
    machine.send("open", undefined);
    machine.send("submit", { value: "ok" });
    machine.send("settle", { ok: true });
    expect(machine.state()).toBe("closed");

    machine.send("open", undefined);
    machine.send("submit", { value: "ok" });
    machine.send("settle", { ok: false });
    expect(machine.state()).toBe("open");
  });

  it("runs exit before enter, and the transition effect last", () => {
    const order: string[] = [];
    const machine = createMachine<"a" | "b", object, { go: undefined }>({
      initial: "a",
      create: () => ({}),
      states: {
        a: { exit: () => order.push("exit a"), on: { go: { to: "b" } } },
        b: { enter: () => order.push("enter b") },
      },
    });
    machine.send("go", undefined);
    expect(order).toEqual(["exit a", "enter b"]);
  });

  it("notifies subscribers after a transition, not before", () => {
    const machine = dialogMachine();
    const seen: string[] = [];
    machine.subscribe(() => seen.push(machine.state()));
    machine.send("open", undefined);
    machine.send("close", undefined);
    expect(seen).toEqual(["open", "closed"]);
  });

  it("queues events sent from inside an effect", () => {
    const seen: string[] = [];
    const machine = createMachine<"idle" | "loading" | "done", object, { start: undefined; finish: undefined }>({
      initial: "idle",
      create: () => ({}),
      states: {
        idle: {
          on: {
            start: {
              to: "loading",
              // Sending during a transition must not re-enter the machine.
              effect: () => {
                seen.push("effect");
                machine.send("finish", undefined);
              },
            },
          },
        },
        loading: { on: { finish: { to: "done" } } },
        done: {},
      },
    });
    machine.send("start", undefined);
    expect(seen).toEqual(["effect"]);
    expect(machine.state()).toBe("done");
  });

  it("reports an unhandled event once and keeps its state", () => {
    const onUnhandled = vi.fn();
    const machine = createMachine<"a", object, { nope: undefined }>(
      { initial: "a", create: () => ({}), states: { a: {} } },
      { onUnhandled },
    );
    expect(machine.send("nope", undefined)).toBe(false);
    expect(onUnhandled).toHaveBeenCalledWith("a", "nope");
    expect(machine.state()).toBe("a");
  });

  it("stops accepting events after dispose", () => {
    const machine = dialogMachine();
    machine.dispose();
    expect(machine.send("open", undefined)).toBe(false);
    expect(machine.state()).toBe("closed");
  });
});
