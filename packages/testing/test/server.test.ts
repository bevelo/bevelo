// Tests for checkServer using fabricated server-renderable components.
import { describe, expect, it } from "vite-plus/test";
import { checkServer, ServerError, serverMarkup } from "../src/server";

/** A well-behaved renderable: full markup, hydrate consumed on connect. */
const good = {
  render(props: Record<string, unknown> = {}, options: { hydrate?: boolean } = {}) {
    const label = typeof props.label === "string" ? props.label : "Save";
    const hydrate = options.hydrate === true ? " hydrate" : "";
    return `<fake-button${hydrate}><button data-part="root" type="button"><span data-part="label">${label}</span></button></fake-button>`;
  },
};


/** Simulates the upgrade path: the element connects and consumes hydrate. */
function adopt(container: HTMLElement): HTMLElement | null {
  const host = container.firstElementChild as HTMLElement | null;
  host?.removeAttribute("hydrate");
  return host;
}

describe("checkServer", () => {
  it("passes a complete renderable and reports parts", () => {
    const report = checkServer(good, { label: "Save" }, { connect: adopt });
    expect(report.parts).toContain("root");
    expect(report.markup).toContain("Save");
    expect(report.adopted).toBe(true);
  });

  it("verifies the adopted host with the caller's assertions", () => {
    const seen: string[] = [];
    checkServer(good, {}, {
      connect: adopt,
      verify: (host) => {
        seen.push(host.tagName.toLowerCase());
      },
    });
    expect(seen).toEqual(["fake-button"]);
  });

  it("connects through the caller's upgrade hook", () => {
    let connected = 0;
    checkServer(good, {}, {
      connect: (container) => {
        connected += 1;
        const host = container.firstElementChild as HTMLElement;
        host.removeAttribute("hydrate");
        return host;
      },
    });
    expect(connected).toBe(1);
  });

  it("fails an empty server render", () => {
    const empty = { render: () => "" };
    try {
      checkServer(empty);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ServerError);
      expect((error as ServerError).phase).toBe("empty");
    }
  });

  it("fails markup without parts", () => {
    const bare = { render: () => "<div><p>no parts here</p></div>" };
    expect(() => checkServer(bare)).toThrowError(/no part markers/);
  });

  it("fails malformed markup in the parse phase", () => {
    const broken = { render: () => '<div data-part="root"><span></div>' };
    try {
      checkServer(broken);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ServerError);
      expect((error as ServerError).phase).toBe("parse");
    }
  });

  it("fails when expected parts are missing", () => {
    expect(() => checkServer(good, {}, { connect: adopt, expectParts: ["root", "icon"] })).toThrowError(
      /part "icon" is missing/,
    );
    checkServer(good, {}, { connect: adopt, expectParts: ["root", "label"] });
  });

  it("fails when the hydrate marker survives insertion", () => {
    // No connect hook consumes it, and nothing upgrades fake-button.
    expect(() => checkServer(good, {})).toThrowError(/hydrate marker/);
    // With a consumer it passes.
    checkServer(good, {}, {
      connect: (container) => {
        const host = container.firstElementChild as HTMLElement;
        host.removeAttribute("hydrate");
        return host;
      },
    });
  });

  it("fails when hydration doubles the tree", () => {
    expect(() =>
      checkServer(good, {}, {
        connect: (container) => {
          const host = container.firstElementChild as HTMLElement;
          host.removeAttribute("hydrate");
          host.append(document.createElement("button"), document.createElement("i"));
          return host;
        },
      }),
    ).toThrowError(/duplicated|trees/);
  });

  it("fails a render that throws, naming the render phase", () => {
    const throwing = {
      render(): string {
        throw new Error("document is not defined");
      },
    };
    try {
      checkServer(throwing);
      expect.unreachable();
    } catch (error) {
      expect((error as ServerError).phase).toBe("render");
      expect((error as ServerError).message).toContain("document is not defined");
    }
  });
});

describe("serverMarkup", () => {
  it("round-trips the render through the markup tree", () => {
    const out = serverMarkup(good, { label: "Hi" });
    expect(out).toContain("Hi");
    expect(out).toContain('data-part="root"');
  });
});
