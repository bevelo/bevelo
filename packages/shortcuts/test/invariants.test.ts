import { afterEach, describe, expect, it } from "vite-plus/test";
import { pushLayer } from "@bevelo/core/platform";
import { exploreModel, forall, gen } from "../../../scripts/lib/verify-kit";
import { createShortcuts } from "../src/index";

afterEach(() => {
  document.body.innerHTML = "";
});

type ScopeId = "s0" | "s1";
type ChordId = "mod+k" | "escape";
type TargetKind = "page" | "pageEl" | "modalEl";

interface BindingSpec {
  readonly id: number;
  readonly chord: ChordId;
  readonly scope: ScopeId | undefined;
  readonly target: TargetKind;
  readonly declines: boolean;
}

type ShortcutsAction =
  | { readonly type: "register"; readonly chord: ChordId; readonly scope: ScopeId | undefined; readonly target: TargetKind; readonly declines: boolean }
  | { readonly type: "unregisterFirst" }
  | { readonly type: "toggleScope"; readonly scope: ScopeId }
  | { readonly type: "toggleModal" }
  | { readonly type: "togglePageHidden" }
  | { readonly type: "togglePageInert" }
  | { readonly type: "handle"; readonly chord: ChordId }
  | { readonly type: "dispose" };

interface ModelState {
  readonly trace: readonly ShortcutsAction[];
  readonly bindings: readonly BindingSpec[];
  readonly nextId: number;
  readonly scopes: Readonly<Record<ScopeId, boolean>>;
  readonly modalOpen: boolean;
  readonly pageHidden: boolean;
  readonly pageInert: boolean;
  readonly disposed: boolean;
  readonly lastHandled: boolean | undefined;
  readonly lastTriggeredIds: readonly number[];
  readonly listEnabled: readonly boolean[];
  readonly registerThrewAfterDispose: boolean;
}

function replayTrace(trace: readonly ShortcutsAction[]): Omit<ModelState, "trace"> {
  document.body.innerHTML = "";
  const pageWrap = document.createElement("div");
  const pageBtn = document.createElement("button");
  pageWrap.append(pageBtn);
  document.body.append(pageWrap);

  const modal = document.createElement("dialog");
  modal.setAttribute("aria-modal", "true");
  const modalBtn = document.createElement("button");
  modal.append(modalBtn);
  document.body.append(modal);

  const shortcuts = createShortcuts({ platform: "mac" });
  let modalLayer: ReturnType<typeof pushLayer> | undefined;

  const liveBindings: { spec: BindingSpec; unreg: () => void }[] = [];
  let nextId = 1;
  const scopes: Record<ScopeId, boolean> = { s0: false, s1: false };
  let modalOpen = false;
  let pageHidden = false;
  let pageInert = false;
  let disposed = false;
  let lastHandled: boolean | undefined;
  let lastTriggeredIds: number[] = [];
  let registerThrewAfterDispose = false;

  try {
    for (const action of trace) {
      switch (action.type) {
        case "register": {
          const id = nextId;
          nextId += 1;
          const spec: BindingSpec = {
            id,
            chord: action.chord,
            scope: action.scope,
            target: action.target,
            declines: action.declines,
          };
          const elOption =
            action.target === "page"
              ? undefined
              : action.target === "pageEl"
                ? pageBtn
                : modalBtn;
          try {
            const unreg = shortcuts.register(
              action.chord,
              () => {
                lastTriggeredIds.push(id);
                return action.declines ? false : undefined;
              },
              {
                ...(action.scope !== undefined ? { scope: action.scope } : {}),
                ...(elOption !== undefined ? { element: elOption } : {}),
                id: `b-${id}`,
              },
            );
            liveBindings.push({ spec, unreg });
          } catch {
            registerThrewAfterDispose = true;
          }
          break;
        }
        case "unregisterFirst": {
          const first = liveBindings.shift();
          first?.unreg();
          break;
        }
        case "toggleScope": {
          scopes[action.scope] = !scopes[action.scope];
          shortcuts.setScope(action.scope, scopes[action.scope]);
          break;
        }
        case "toggleModal": {
          if (modalLayer === undefined) {
            modalLayer = pushLayer(modal, { modal: true });
            modalOpen = true;
          } else {
            modalLayer.release();
            modalLayer = undefined;
            modalOpen = false;
          }
          break;
        }
        case "togglePageHidden": {
          pageHidden = !pageHidden;
          if (pageHidden) pageBtn.setAttribute("hidden", "");
          else pageBtn.removeAttribute("hidden");
          break;
        }
        case "togglePageInert": {
          pageInert = !pageInert;
          if (pageInert) pageWrap.setAttribute("inert", "");
          else pageWrap.removeAttribute("inert");
          break;
        }
        case "handle": {
          lastTriggeredIds = [];
          const ev =
            action.chord === "mod+k"
              ? new KeyboardEvent("keydown", { key: "k", metaKey: true, cancelable: true })
              : new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
          lastHandled = shortcuts.handle(ev);
          break;
        }
        case "dispose": {
          shortcuts.dispose();
          disposed = true;
          liveBindings.length = 0;
          break;
        }
      }
    }

    const infos = shortcuts.list();
    return {
      bindings: liveBindings.map((b) => b.spec),
      nextId,
      scopes: { ...scopes },
      modalOpen,
      pageHidden,
      pageInert,
      disposed,
      lastHandled,
      lastTriggeredIds,
      listEnabled: infos.map((info) => info.enabled),
      registerThrewAfterDispose,
    };
  } finally {
    modalLayer?.release();
    shortcuts.dispose();
    document.body.innerHTML = "";
  }
}

function expectedEnabled(
  spec: BindingSpec,
  state: Pick<ModelState, "scopes" | "modalOpen" | "pageHidden" | "pageInert">,
): boolean {
  if (spec.scope !== undefined && !state.scopes[spec.scope]) {
    return false;
  }
  if (spec.target === "page") {
    return !state.modalOpen;
  }
  if (spec.target === "pageEl") {
    return !state.pageHidden && !state.pageInert && !state.modalOpen;
  }
  return true;
}

describe("@bevelo/shortcuts state-space invariants", () => {
  it("explores createShortcuts registration priority, scopes, layers, and dispose", () => {
    const result = exploreModel<ModelState, ShortcutsAction>({
      initial: () => ({
        trace: [],
        ...replayTrace([]),
      }),
      key: (s) =>
        [
          s.disposed ? "D" : "A",
          s.modalOpen ? 1 : 0,
          s.pageHidden ? 1 : 0,
          s.pageInert ? 1 : 0,
          s.scopes.s0 ? 1 : 0,
          s.scopes.s1 ? 1 : 0,
          s.bindings.map((b) => `${b.chord}:${b.scope ?? ""}:${b.target}:${b.declines ? 1 : 0}`).join(","),
        ].join("|"),
      actions: (s) => {
        if (s.disposed) {
          return [
            { type: "handle", chord: "mod+k" },
            { type: "register", chord: "mod+k", scope: undefined, target: "page", declines: false },
          ];
        }
        const actions: ShortcutsAction[] = [
          { type: "toggleScope", scope: "s0" },
          { type: "toggleModal" },
          { type: "togglePageHidden" },
          { type: "togglePageInert" },
          { type: "handle", chord: "mod+k" },
          { type: "handle", chord: "escape" },
          { type: "dispose" },
        ];
        if (s.bindings.length < 3) {
          actions.push(
            { type: "register", chord: "mod+k", scope: undefined, target: "page", declines: false },
            { type: "register", chord: "mod+k", scope: "s0", target: "pageEl", declines: true },
            { type: "register", chord: "mod+k", scope: undefined, target: "modalEl", declines: false },
            { type: "register", chord: "escape", scope: undefined, target: "page", declines: false },
          );
        }
        if (s.bindings.length > 0) {
          actions.push({ type: "unregisterFirst" });
        }
        return actions;
      },
      step: (s, action) => {
        const nextTrace = [...s.trace, action];
        return {
          trace: nextTrace,
          ...replayTrace(nextTrace),
        };
      },
      maxDepth: 4,
      maxStates: 2500,
      invariants: [
        {
          name: "list-matches-live-bindings-and-enabled",
          check(state) {
            if (state.disposed) {
              return state.listEnabled.length === 0 || "disposed instance must list 0 shortcuts";
            }
            if (state.listEnabled.length !== state.bindings.length) {
              return `list length ${state.listEnabled.length} !== bindings ${state.bindings.length}`;
            }
            for (let i = 0; i < state.bindings.length; i += 1) {
              const want = expectedEnabled(state.bindings[i]!, state);
              if (state.listEnabled[i] !== want) {
                return `binding ${i} enabled=${state.listEnabled[i]} expected ${want}`;
              }
            }
            return true;
          },
        },
        {
          name: "registration-order-priority-and-fallthrough",
          check(state, prev, action) {
            if (action?.type !== "handle") return true;
            if (prev?.disposed) {
              return (
                (state.lastHandled === false && state.lastTriggeredIds.length === 0) ||
                "disposed instance handled key event"
              );
            }
            const expectedTriggered: number[] = [];
            let expectedHandled = false;
            for (const b of state.bindings) {
              if (b.chord !== action.chord || !expectedEnabled(b, state)) {
                continue;
              }
              expectedTriggered.push(b.id);
              if (!b.declines) {
                expectedHandled = true;
                break;
              }
            }
            if (state.lastHandled !== expectedHandled) {
              return `handle returned ${state.lastHandled}, expected ${expectedHandled}`;
            }
            if (state.lastTriggeredIds.join(",") !== expectedTriggered.join(",")) {
              return `triggered [${state.lastTriggeredIds.join(",")}] !== expected [${expectedTriggered.join(",")}]`;
            }
            return true;
          },
        },
        {
          name: "register-throws-after-dispose",
          check(state, prev, action) {
            if (prev?.disposed && action?.type === "register") {
              return state.registerThrewAfterDispose || "register() did not throw after dispose()";
            }
            return true;
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.statesExplored).toBeGreaterThan(100);
    }
  }, 30_000);

  it("suppresses plain keys in typing targets while allowing command-modified chords", () => {
    forall(
      gen.record({
        tag: gen.pick(["input", "textarea", "div-editable", "button"] as const),
        chord: gen.pick(["k", "mod+k", "alt+k", "shift+k"] as const),
        prevented: gen.bool(),
        composing: gen.bool(),
        repeat: gen.bool(),
      }),
      (cfg) => {
        document.body.innerHTML = "";
        const target =
          cfg.tag === "div-editable"
            ? document.createElement("div")
            : document.createElement(cfg.tag);
        if (cfg.tag === "div-editable") {
          target.setAttribute("contenteditable", "true");
        }
        document.body.append(target);

        const shortcuts = createShortcuts({ platform: "other" });
        let hits = 0;
        shortcuts.register(cfg.chord, () => {
          hits += 1;
        });

        try {
          const event = new KeyboardEvent("keydown", {
            key: "k",
            ctrlKey: cfg.chord === "mod+k",
            altKey: cfg.chord === "alt+k",
            shiftKey: cfg.chord === "shift+k",
            isComposing: cfg.composing,
            repeat: cfg.repeat,
            bubbles: true,
            cancelable: true,
          });
          if (cfg.prevented) {
            event.preventDefault();
          }
          Object.defineProperty(event, "target", { value: target });
          const handled = shortcuts.handle(event);

          const typingTarget = cfg.tag !== "button";
          const hasCommandMod = cfg.chord === "mod+k" || cfg.chord === "alt+k";
          const shouldFire =
            !cfg.prevented && !cfg.composing && !cfg.repeat && (!typingTarget || hasCommandMod);

          expect(handled).toBe(shouldFire);
          expect(hits).toBe(shouldFire ? 1 : 0);
        } finally {
          shortcuts.dispose();
          document.body.innerHTML = "";
        }
      },
      { runs: 120 },
    );
  });
});
