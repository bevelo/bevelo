import { describe, expect, it } from "vite-plus/test";
import { matchesAccept, parseAccept, readFiles } from "../../src/foundation/forms";

const file = (name: string, type: string, size = 10) => ({ name, type, size });

describe("parseAccept", () => {
  it("reads MIME types, wildcards and extensions", () => {
    expect(parseAccept("image/png, .pdf, image/*, */*")).toEqual([
      { kind: "mime", type: "image/png" },
      { kind: "extension", suffix: ".pdf" },
      { kind: "mime", type: "image/*" },
      { kind: "any" },
    ]);
    expect(parseAccept([" .PNG ", "TEXT/CSV"])).toEqual([
      { kind: "extension", suffix: ".png" },
      { kind: "mime", type: "text/csv" },
    ]);
  });

  it("drops what is neither a type nor an extension, like a browser does", () => {
    expect(parseAccept("image, *, .")).toEqual([{ kind: "any" }]);
    expect(parseAccept(undefined)).toEqual([]);
    expect(parseAccept("")).toEqual([]);
    expect(parseAccept(" , , ")).toEqual([]);
  });
});

describe("matchesAccept", () => {
  it("accepts anything when the list is empty or a wildcard", () => {
    expect(matchesAccept(file("a.bin", "application/octet-stream"), "")).toBe(true);
    expect(matchesAccept(file("a.bin", ""), "*/*")).toBe(true);
  });

  it("matches extensions by name, whatever the platform reports", () => {
    const csv = file("Report.CSV", "application/vnd.ms-excel");
    expect(matchesAccept(csv, ".csv")).toBe(true);
    expect(matchesAccept(csv, "text/csv")).toBe(false);
  });

  it("matches the any-image case and MIME types with parameters", () => {
    expect(matchesAccept(file("a.svg", "image/svg+xml"), "image/*")).toBe(true);
    expect(matchesAccept(file("a.png", "image/png"), "image/*")).toBe(true);
    expect(matchesAccept(file("a.txt", "text/plain"), "image/*")).toBe(false);
    expect(matchesAccept(file("a.csv", "text/csv; charset=utf-8"), "text/csv")).toBe(true);
  });

  it("refuses a MIME pattern when the platform knows no type", () => {
    // An unknown type cannot be claimed to match; an extension still can.
    expect(matchesAccept(file("a.png", ""), "image/png")).toBe(false);
    expect(matchesAccept(file("a.png", ""), ".png")).toBe(true);
  });

  it("accepts a non-ASCII name by its extension", () => {
    expect(matchesAccept(file("\u0444\u043e\u0442\u043e.jpg", "image/jpeg"), ".jpg")).toBe(true);
  });
});

describe("readFiles", () => {
  it("splits accepted from rejected with every reason, in order", () => {
    const entries = [
      file("good.png", "image/png", 100),
      file("huge.png", "image/png", 5000),
      file("notes.txt", "text/plain", 10),
      file("huge.txt", "text/plain", 9000),
    ];
    const result = readFiles(entries, { accept: "image/*", maxSize: 1000 });
    expect(result.accepted.map((entry) => entry.name)).toEqual(["good.png"]);
    expect(result.rejected.map((entry) => [entry.file.name, entry.codes])).toEqual([
      ["huge.png", ["size"]],
      ["notes.txt", ["type"]],
      ["huge.txt", ["type", "size"]],
    ]);
  });

  it("takes one file unless multiple says otherwise, and caps at maxFiles", () => {
    const entries = [file("a.png", "image/png"), file("b.png", "image/png"), file("c.png", "image/png")];
    expect(readFiles(entries, {}).accepted.map((entry) => entry.name)).toEqual(["a.png"]);
    expect(readFiles(entries, { multiple: true })).toMatchObject({ accepted: entries, rejected: [] });
    const capped = readFiles(entries, { multiple: true, maxFiles: 2 });
    expect(capped.accepted).toHaveLength(2);
    expect(capped.rejected[0]?.codes).toEqual(["count"]);
    // A single file with maxFiles 0 is still a count problem, not a type one.
    expect(readFiles(entries.slice(0, 1), { maxFiles: 0 }).rejected[0]?.codes).toEqual(["count"]);
  });

  it("checks a minimum size too", () => {
    expect(readFiles([file("tiny.png", "image/png", 3)], { minSize: 10 }).rejected[0]?.codes).toEqual(["size"]);
    expect(readFiles([file("tiny.png", "image/png", 10)], { minSize: 10 }).accepted).toHaveLength(1);
  });

  it("runs the host's check only on files that passed, with its own code", () => {
    const seen: string[] = [];
    const result = readFiles(
      [file("a.png", "image/png"), file("b.txt", "text/plain"), file("c.png", "image/png")],
      {
        accept: "image/*",
        multiple: true,
        validate: (entry) => {
          seen.push(entry.name);
          return entry.name === "c.png" ? "duplicate" : undefined;
        },
      },
    );
    expect(seen).toEqual(["a.png", "c.png"]);
    expect(result.rejected.map((entry) => [entry.file.name, entry.codes])).toEqual([
      ["b.txt", ["type"]],
      ["c.png", ["duplicate"]],
    ]);
  });

  it("handles no files, and treats a size bound as a bound", () => {
    expect(readFiles([])).toEqual({ accepted: [], rejected: [] });
    expect(readFiles([file("empty", "", 0)], { minSize: 0 }).accepted).toHaveLength(1);
    expect(readFiles([file("empty", "", 0)], { minSize: 1 }).rejected[0]?.codes).toEqual(["size"]);
    // Infinity bytes is bigger than any maximum that exists.
    expect(readFiles([file("huge", "", Number.POSITIVE_INFINITY)], { maxSize: 1 }).rejected[0]?.codes).toEqual(["size"]);
  });

  it("keeps the order the files arrived in", () => {
    const entries = [file("z", "", 1), file("a", "", 1), file("m", "", 1)];
    expect(readFiles(entries, { multiple: true }).accepted.map((entry) => entry.name)).toEqual(["z", "a", "m"]);
  });
});
