import { describe, expect, it } from "vite-plus/test";
import {
  canReadClipboard,
  clipboardFailure,
  clipboardStrategy,
} from "../../../dom/src/foundation/platform/clipboard";
import type { ClipboardEnvironment } from "../../../dom/src/foundation/platform/index";

const env = (overrides: Partial<ClipboardEnvironment> = {}): ClipboardEnvironment => ({
  api: true,
  secure: true,
  focused: true,
  fallback: true,
  ...overrides,
});

describe("clipboardFailure", () => {
  it("reads a missing API as unsupported, because nothing threw", () => {
    expect(clipboardFailure(undefined)).toBe("unsupported");
    expect(clipboardFailure(null)).toBe("unsupported");
  });

  it("names a refusal", () => {
    expect(clipboardFailure({ name: "NotAllowedError" })).toBe("denied");
    expect(clipboardFailure({ name: "SecurityError" })).toBe("denied");
  });

  it("names a missing feature", () => {
    expect(clipboardFailure({ name: "NotSupportedError" })).toBe("unsupported");
  });

  it("names data the clipboard cannot hold", () => {
    expect(clipboardFailure({ name: "DataError" })).toBe("invalid");
  });

  it("names an operation that could not be done now", () => {
    expect(clipboardFailure({ name: "NotFoundError" })).toBe("unavailable");
    expect(clipboardFailure({ name: "AbortError" })).toBe("unavailable");
  });

  it("does not report an anonymous failure as a refusal", () => {
    expect(clipboardFailure({})).toBe("unavailable");
    expect(clipboardFailure({ name: "" })).toBe("unavailable");
    expect(clipboardFailure({ name: 42 })).toBe("unavailable");
    expect(clipboardFailure("nope")).toBe("unavailable");
    expect(clipboardFailure(new Error("nope"))).toBe("unavailable");
    expect(clipboardFailure({ name: "SomeNewError" })).toBe("unavailable");
  });
});

describe("clipboardStrategy", () => {
  it("uses the async API where it can be used", () => {
    expect(clipboardStrategy(env())).toBe("clipboard-api");
  });

  it("falls back to the synchronous route for an unfocused document", () => {
    expect(clipboardStrategy(env({ focused: false }))).toBe("exec-command");
  });

  it("falls back for an insecure page", () => {
    expect(clipboardStrategy(env({ secure: false }))).toBe("exec-command");
  });

  it("answers none when there is no route at all", () => {
    expect(clipboardStrategy(env({ focused: false, fallback: false }))).toBe("none");
    expect(clipboardStrategy(env({ api: false, fallback: false }))).toBe("none");
    expect(clipboardStrategy(env({ api: false, secure: false, focused: false, fallback: false }))).toBe(
      "none",
    );
  });

  it("falls back even with no API, for the browser that only has execCommand", () => {
    expect(clipboardStrategy(env({ api: false }))).toBe("exec-command");
  });
});

describe("canReadClipboard", () => {
  it("needs the API, a secure page and focus", () => {
    expect(canReadClipboard(env())).toBe(true);
    expect(canReadClipboard(env({ api: false }))).toBe(false);
    expect(canReadClipboard(env({ secure: false }))).toBe(false);
    expect(canReadClipboard(env({ focused: false }))).toBe(false);
  });

  it("does not accept the synchronous route as a substitute", () => {
    expect(canReadClipboard(env({ api: false, fallback: true }))).toBe(false);
  });
});
