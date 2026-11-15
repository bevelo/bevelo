import { describe, expect, it } from "vite-plus/test";
import { MarkupParseError, parseMarkup, renderMarkup } from "../src/markup";

describe("renderMarkup", () => {
  it("serialises a tag, its attributes and its text children", () => {
    expect(
      renderMarkup({
        tag: "p",
        attrs: { id: "intro", class: "lead" },
        children: ["Hello"],
      }),
    ).toBe('<p id="intro" class="lead">Hello</p>');
  });

  it("serialises nested elements and number children", () => {
    expect(
      renderMarkup({
        tag: "section",
        children: [
          { tag: "h2", children: ["Title"] },
          { tag: "p", children: [0, " items"] },
        ],
      }),
    ).toBe("<section><h2>Title</h2><p>0 items</p></section>");
  });

  it("escapes text content", () => {
    expect(renderMarkup({ tag: "p", children: ["5 < 6 & 7 > 4"] })).toBe(
      "<p>5 &lt; 6 &amp; 7 &gt; 4</p>",
    );
  });

  it("escapes attribute values", () => {
    expect(
      renderMarkup({
        tag: "p",
        attrs: { title: 'a & b "c" <d>' },
      }),
    ).toBe('<p title="a &amp; b &quot;c&quot; &lt;d&gt;"></p>');
  });

  it("omits false, null and undefined attributes and writes true as empty", () => {
    expect(
      renderMarkup({
        tag: "input",
        attrs: {
          disabled: true,
          readonly: false,
          hidden: null,
          title: undefined,
          value: "x",
        },
      }),
    ).toBe('<input disabled="" value="x">');
  });

  it("serialises void elements without a closing tag", () => {
    expect(renderMarkup({ tag: "br" })).toBe("<br>");
    expect(renderMarkup({ tag: "img", attrs: { alt: "" } })).toBe('<img alt="">');
  });

  it("refuses children on a void element, which has no HTML representation", () => {
    expect(() => renderMarkup({ tag: "br", children: ["x"] })).toThrow(/void element/u);
  });

  it("rejects an element name that could break the markup", () => {
    expect(() => renderMarkup({ tag: "p onload=x" })).toThrow(/invalid element name/u);
  });
});

describe("parseMarkup", () => {
  it("parses tags, attributes and text into a tree", () => {
    expect(parseMarkup('<p id="a">Hi <strong>there</strong></p>')).toEqual({
      tag: "p",
      attrs: { id: "a" },
      children: ["Hi ", { tag: "strong", children: ["there"] }],
    });
  });

  it("parses boolean attributes and single-quoted values", () => {
    expect(parseMarkup("<input disabled value='x'>")).toEqual({
      tag: "input",
      attrs: { disabled: "", value: "x" },
    });
  });

  it("decodes named and numeric entities", () => {
    const node = parseMarkup('<p title="a &amp; b">&lt;&#65;&#x42;&gt;</p>');
    expect(node.attrs?.title).toBe("a & b");
    expect(node.children).toEqual(["<AB>"]);
  });

  it("ignores whitespace around the root element", () => {
    expect(parseMarkup("  \n<p>x</p>\n ")).toEqual({ tag: "p", children: ["x"] });
  });

  it("round-trips escaping, void elements and boolean attributes", () => {
    const html =
      '<div title="a &amp; b &quot;q&quot; &lt;x&gt;">1 &lt; 2 &amp; 3<br><input disabled=""></div>';
    const rendered = renderMarkup(parseMarkup(html));
    expect(rendered).toBe(html);
  });

  it("reports an unclosed element with its offset", () => {
    try {
      parseMarkup("<div><span>x</span>");
      throw new Error("expected parseMarkup to throw");
    } catch (error) {
      expect(error).toBeInstanceOf(MarkupParseError);
      if (error instanceof MarkupParseError) {
        expect(error.message).toMatch(/unclosed <div>/u);
        expect(error.index).toBeGreaterThan(0);
      }
    }
  });

  it("rejects a mismatched closing tag", () => {
    expect(() => parseMarkup("<div><span>x</div></span>")).toThrow(/does not match/u);
  });

  it("rejects content after the root element", () => {
    expect(() => parseMarkup("<p>a</p><p>b</p>")).toThrow(/after the root element/u);
  });

  it("rejects text-only markup, which no description tree produces", () => {
    expect(() => parseMarkup("hello")).toThrow(/expected "<"/u);
    expect(() => parseMarkup("   ")).toThrow(/expected an element/u);
  });

  it("rejects an unterminated attribute value", () => {
    expect(() => parseMarkup('<p title="open>')).toThrow(/unterminated value/u);
  });

  it("rejects a self-closing non-void element, which browsers would keep open", () => {
    expect(() => parseMarkup("<div/>")).toThrow(/self-closing <div>/u);
    expect(parseMarkup("<br/>")).toEqual({ tag: "br" });
  });
});
