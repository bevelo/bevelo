// @vitest-environment jsdom
// loadImageBitmap, with Image and createImageBitmap replaced by stubs: which CORS mode is requested
// and when, what it returns for each platform answer, and that no failure throws or logs.
//
// jsdom has neither a decoder nor createImageBitmap, so the success path is reachable only through
// the stubs. That is the contract under test: the function asks the platform the right question,
// sets the CORS mode before it starts the request, and turns every answer into a bitmap or into an
// absence. A missing environment reads as an absence too, which is what a Node process gets.

import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { loadImageBitmap } from "../src/image";

/** The state the stub image held at the moment its src was set: the request as the browser would send it. */
interface Request {
  readonly src: string;
  readonly crossOrigin: string | null;
}

/**
 * How the stub image settles once its src is set. `onerror` fires the error event and leaves decode
 * pending forever, which is what a request that never produced an image looks like.
 */
type Behaviour = "decode" | "onerror" | "decode-reject";

let behaviour: Behaviour = "decode";
let requests: Request[] = [];
let instances: FakeImage[] = [];
/** The src the stub held at each decode() call. A real decoder rejects a call made before src is set. */
let decodeSources: string[] = [];

class FakeImage {
  crossOrigin: string | null = null;
  onerror: (() => void) | null = null;
  private current = "";

  constructor() {
    instances.push(this);
  }

  decode(): Promise<void> {
    decodeSources.push(this.current);
    if (behaviour === "decode-reject") return Promise.reject(new Error("EncodingError"));
    if (behaviour === "decode") return Promise.resolve();
    // onerror: decode never settles, so only the error event can resolve the loader.
    return new Promise<void>(() => {});
  }

  set src(value: string) {
    this.current = value;
    requests.push({ src: value, crossOrigin: this.crossOrigin });
    if (behaviour === "onerror") queueMicrotask(() => this.onerror?.());
  }

  get src(): string {
    return this.current;
  }
}

/** An Image with no decode, the shape of an older platform. */
class NoDecodeImage {
  crossOrigin: string | null = null;
  onerror: (() => void) | null = null;
  set src(value: string) {
    requests.push({ src: value, crossOrigin: this.crossOrigin });
  }
}

const bitmap = { close: () => {} } as unknown as ImageBitmap;
let createBitmap: ReturnType<typeof vi.fn>;

beforeEach(() => {
  behaviour = "decode";
  requests = [];
  instances = [];
  decodeSources = [];
  createBitmap = vi.fn(async () => bitmap);
  vi.stubGlobal("Image", FakeImage);
  vi.stubGlobal("createImageBitmap", createBitmap);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("loadImageBitmap: the request", () => {
  it("requests CORS anonymously by default", async () => {
    await loadImageBitmap("https://example.test/a.png");
    expect(requests).toEqual([{ src: "https://example.test/a.png", crossOrigin: "anonymous" }]);
  });

  it("sets the CORS mode before src, so the request is made with it", async () => {
    await loadImageBitmap("data:image/png;base64,AAAA", { crossOrigin: "use-credentials" });
    expect(requests).toEqual([{ src: "data:image/png;base64,AAAA", crossOrigin: "use-credentials" }]);
  });

  it("an explicit anonymous is the same as the default", async () => {
    await loadImageBitmap("https://example.test/a.png", { crossOrigin: "anonymous" });
    expect(requests[0]?.crossOrigin).toBe("anonymous");
  });
});

describe("loadImageBitmap: success", () => {
  it("decodes only after src is set, so the decode has a request to finish", async () => {
    await loadImageBitmap("https://example.test/a.png");
    expect(decodeSources).toEqual(["https://example.test/a.png"]);
  });

  it("resolves the bitmap createImageBitmap made from the decoded image", async () => {
    await expect(loadImageBitmap("https://example.test/a.png")).resolves.toBe(bitmap);
    expect(createBitmap).toHaveBeenCalledTimes(1);
    expect(createBitmap).toHaveBeenCalledWith(instances[0]);
  });
});

describe("loadImageBitmap: failures resolve undefined and never throw", () => {
  it("resolves undefined when the request fails (onerror), and does not decode or log", async () => {
    behaviour = "onerror";
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(loadImageBitmap("https://example.test/missing.png")).resolves.toBeUndefined();
    expect(createBitmap).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it("resolves undefined when decode rejects", async () => {
    behaviour = "decode-reject";
    await expect(loadImageBitmap("https://example.test/corrupt.png")).resolves.toBeUndefined();
    expect(createBitmap).not.toHaveBeenCalled();
  });

  it("resolves undefined when createImageBitmap rejects", async () => {
    createBitmap = vi.fn(async () => {
      throw new Error("InvalidStateError");
    });
    vi.stubGlobal("createImageBitmap", createBitmap);
    await expect(loadImageBitmap("https://example.test/a.png")).resolves.toBeUndefined();
  });

  it("resolves undefined when there is no Image constructor (Node)", async () => {
    vi.stubGlobal("Image", undefined);
    await expect(loadImageBitmap("https://example.test/a.png")).resolves.toBeUndefined();
    expect(requests).toHaveLength(0);
  });

  it("resolves undefined when Image has no decode, and never sets src", async () => {
    vi.stubGlobal("Image", NoDecodeImage);
    await expect(loadImageBitmap("https://example.test/a.png")).resolves.toBeUndefined();
    expect(requests).toHaveLength(0);
  });

  it("resolves undefined when there is no createImageBitmap", async () => {
    vi.stubGlobal("createImageBitmap", undefined);
    await expect(loadImageBitmap("https://example.test/a.png")).resolves.toBeUndefined();
  });

  it("resolves undefined when the Image constructor itself throws", async () => {
    vi.stubGlobal(
      "Image",
      class {
        constructor() {
          throw new Error("no image");
        }
      },
    );
    await expect(loadImageBitmap("https://example.test/a.png")).resolves.toBeUndefined();
  });
});
