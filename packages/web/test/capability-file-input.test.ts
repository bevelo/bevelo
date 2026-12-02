// <bevelo-file-input> capabilities React offers beyond the primitive: the
// imperative api on the element.

import { flush } from "@bevelo/core";
import type { PrimitiveFileInputApi } from "@bevelo/core";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { UiFileInputElement } from "../src/elements/file-input";

const file = (name: string): File => new File(["x"], name, { type: "text/plain" });

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

describe("bevelo-file-input capabilities", () => {
  it("capability(file-input.controller) adds, removes, clears and opens through the element's api", () => {
    const element = new UiFileInputElement();
    element.setAttribute("multiple", "");
    document.body.append(element);
    flush();
    const changes: Event[] = [];
    element.addEventListener("bevelo-change", (event) => changes.push(event));
    const api = (element as unknown as { api: PrimitiveFileInputApi }).api;
    api.add([file("a.txt"), file("b.txt")]);
    flush();
    expect(changes).toHaveLength(1);
    expect(element.querySelectorAll("[data-part='input-item']")).toHaveLength(2);
    api.remove(0);
    flush();
    expect(api.files().map((entry) => entry.name)).toEqual(["b.txt"]);
    expect(element.querySelectorAll("[data-part='input-item']")).toHaveLength(1);
    api.clear();
    flush();
    expect(api.files()).toEqual([]);

    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    api.open();
    expect(click).toHaveBeenCalledTimes(1);
  });
});
