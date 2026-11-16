import { describe, expect, it } from "vite-plus/test";
import { accessibleName, accessibleRole } from "../src/a11y";

/** Puts markup in the document and returns the element a selector names; table
 * parts need their table around them or the parser drops them. */
function at(html: string, selector: string): Element {
  document.body.innerHTML = html;
  const element = document.querySelector(selector);
  if (element === null) {
    throw new Error("the markup produced no " + selector);
  }
  return element;
}

/** Puts markup in the document and returns its first element, so the adapter runs
 * over a real Element rather than a description of one. */
function mount<T extends Element = HTMLElement>(html: string): T {
  document.body.innerHTML = html;
  const element = document.body.firstElementChild;
  if (element === null) {
    throw new Error("the markup produced no element");
  }
  return element as unknown as T;
}

describe("accessibleName", () => {
  it("joins the labelledby targets with a space, in token order", () => {
    const button = mount(
      '<button aria-labelledby="one two"><span id="one">Save</span><span id="two">as draft</span></button>',
    );
    expect(accessibleName(button)).toBe("Save as draft");
  });

  it("falls back when a labelledby id resolves to nothing", () => {
    expect(accessibleName(mount('<button aria-labelledby="nope" aria-label="Close">x</button>'))).toBe("Close");
  });

  it("resolves a labelledby target inside a shadow root", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = '<span id="shadow-label">Shadow</span><button aria-labelledby="shadow-label">x</button>';
    const button = root.querySelector("button");
    expect(button).not.toBeNull();
    expect(accessibleName(button as Element)).toBe("Shadow");
  });

  it("uses a label that points at the control", () => {
    mount('<label for="email">Email address</label><input id="email" type="email">');
    const input = document.querySelector("input");
    expect(input).not.toBeNull();
    expect(accessibleName(input as Element)).toBe("Email address");
  });

  it("uses a label that wraps the control, without repeating the control", () => {
    const label = mount('<label>Remember me<input type="checkbox" placeholder="ignored"></label>');
    const input = label.querySelector("input");
    expect(input).not.toBeNull();
    expect(accessibleName(input as Element)).toBe("Remember me");
  });

  it("takes aria-label and the contents for a button", () => {
    expect(accessibleName(mount('<button aria-label="Close">x</button>'))).toBe("Close");
    expect(accessibleName(mount("<button>Save</button>"))).toBe("Save");
  });

  it("concatenates mixed content, naming the icon and the block inside it", () => {
    const button = mount('<button>Delete <img alt="file"> <div>now</div></button>');
    expect(accessibleName(button)).toBe("Delete file now");
  });

  it("names an icon from its svg title", () => {
    document.body.innerHTML = "<button>Send</button>";
    const button = document.body.firstElementChild;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = "paper plane";
    svg.append(title);
    button?.append(svg);
    expect(accessibleName(button as Element)).toBe("Send paper plane");
  });

  it("skips hidden content and comments", () => {
    const button = mount('<button>Visible<span hidden>no</span><span aria-hidden="true">no</span><!-- no --></button>');
    expect(accessibleName(button)).toBe("Visible");
  });

  it("names an image by its alt and a decorative one by nothing", () => {
    expect(accessibleName(mount('<img alt="A cat" title="ignored">'))).toBe("A cat");
    expect(accessibleName(mount('<img alt="" title="decoration">'))).toBe("");
    expect(accessibleName(mount('<img title="A cat">'))).toBe("A cat");
  });

  it("names a button input by its value and a text field by its placeholder", () => {
    expect(accessibleName(mount('<input type="submit" value="Send">'))).toBe("Send");
    expect(accessibleName(mount('<input type="text" value="typed" placeholder="Search">'))).toBe("Search");
    expect(accessibleName(mount('<input type="text" title="Title" placeholder="Search">'))).toBe("Title");
  });

  it("collapses the whitespace the markup left behind", () => {
    expect(accessibleName(mount("<button>\n   Save\n\u00a0  and\tcontinue \n</button>"))).toBe(
      "Save and continue",
    );
  });

  it("names a detached element by its own aria-label", () => {
    const button = document.createElement("button");
    button.setAttribute("aria-label", "Detached");
    expect(accessibleName(button)).toBe("Detached");
  });

  it("answers the empty string when nothing names the element", () => {
    expect(accessibleName(mount("<div></div>"))).toBe("");
  });
});

describe("accessibleRole", () => {
  it("prefers the explicit role, lowercased, first token only", () => {
    expect(accessibleRole(mount('<div role="ListBox item">'))).toBe("listbox");
  });

  it("maps the tags a component renders", () => {
    expect(accessibleRole(mount('<a href="/">link</a>'))).toBe("link");
    expect(accessibleRole(mount("<a>anchor</a>"))).toBeUndefined();
    expect(accessibleRole(mount("<article></article>"))).toBe("article");
    expect(accessibleRole(mount("<aside></aside>"))).toBe("complementary");
    expect(accessibleRole(mount("<dialog open></dialog>"))).toBe("dialog");
    expect(accessibleRole(mount("<fieldset></fieldset>"))).toBe("group");
    expect(accessibleRole(mount("<h2></h2>"))).toBe("heading");
    expect(accessibleRole(mount("<li></li>"))).toBe("listitem");
    expect(accessibleRole(mount("<main></main>"))).toBe("main");
    expect(accessibleRole(mount("<nav></nav>"))).toBe("navigation");
    expect(accessibleRole(mount("<option></option>"))).toBe("option");
    expect(accessibleRole(mount("<output></output>"))).toBe("status");
    expect(accessibleRole(mount("<progress></progress>"))).toBe("progressbar");
    expect(accessibleRole(mount("<table></table>"))).toBe("table");
    expect(accessibleRole(at("<table><tbody><tr><td></td></tr></tbody></table>", "td"))).toBe("cell");
    expect(accessibleRole(at('<table><tbody><tr><th scope="row"></th></tr></tbody></table>', "th"))).toBe(
      "rowheader",
    );
    expect(accessibleRole(at("<table><tbody><tr><th></th></tr></tbody></table>", "th"))).toBe("columnheader");
    expect(accessibleRole(at("<table><tbody><tr></tr></tbody></table>", "tr"))).toBe("row");
    expect(accessibleRole(at("<table><tbody></tbody></table>", "tbody"))).toBe("rowgroup");
    expect(accessibleRole(at("<table><caption>c</caption></table>", "caption"))).toBe("caption");
    expect(accessibleRole(mount("<textarea></textarea>"))).toBe("textbox");
    expect(accessibleRole(mount("<details></details>"))).toBe("group");
    expect(accessibleRole(mount("<summary>more</summary>"))).toBe("button");
    expect(accessibleRole(mount("<hr>"))).toBe("separator");
    expect(accessibleRole(mount("<blockquote></blockquote>"))).toBe("blockquote");
    expect(accessibleRole(mount("<figure></figure>"))).toBe("figure");
    expect(accessibleRole(mount("<header></header>"))).toBe("banner");
    expect(accessibleRole(mount("<footer></footer>"))).toBe("contentinfo");
    expect(accessibleRole(mount("<menu></menu>"))).toBe("list");
    expect(accessibleRole(mount("<meter></meter>"))).toBe("meter");
    expect(accessibleRole(mount("<optgroup></optgroup>"))).toBe("group");
    expect(accessibleRole(mount("<p></p>"))).toBe("paragraph");
    expect(accessibleRole(mount("<span></span>"))).toBeUndefined();
  });

  it("maps the input types", () => {
    expect(accessibleRole(mount('<input type="button">'))).toBe("button");
    expect(accessibleRole(mount('<input type="image" alt="x">'))).toBe("button");
    expect(accessibleRole(mount('<input type="reset">'))).toBe("button");
    expect(accessibleRole(mount('<input type="checkbox">'))).toBe("checkbox");
    expect(accessibleRole(mount('<input type="radio">'))).toBe("radio");
    expect(accessibleRole(mount('<input type="range">'))).toBe("slider");
    expect(accessibleRole(mount('<input type="number">'))).toBe("spinbutton");
    expect(accessibleRole(mount('<input type="search">'))).toBe("searchbox");
    expect(accessibleRole(mount('<input type="email">'))).toBe("textbox");
    expect(accessibleRole(mount('<input type="tel">'))).toBe("textbox");
    expect(accessibleRole(mount('<input type="url">'))).toBe("textbox");
    expect(accessibleRole(mount('<input type="password">'))).toBe("textbox");
    expect(accessibleRole(mount('<input type="text">'))).toBe("textbox");
    expect(accessibleRole(mount('<input type="file">'))).toBeUndefined();
  });

  it("makes an image presentational when its alt is empty", () => {
    expect(accessibleRole(mount('<img alt="A cat">'))).toBe("img");
    expect(accessibleRole(mount('<img alt="">'))).toBe("presentation");
  });

  it("gives a select a listbox or a combobox role", () => {
    expect(accessibleRole(mount("<select></select>"))).toBe("combobox");
    expect(accessibleRole(mount("<select multiple></select>"))).toBe("listbox");
    expect(accessibleRole(mount('<select size="4"></select>'))).toBe("listbox");
    expect(accessibleRole(mount('<select size="1"></select>'))).toBe("combobox");
  });

  it("gives a form and a section a role only when they have a name", () => {
    expect(accessibleRole(mount("<form></form>"))).toBeUndefined();
    expect(accessibleRole(mount('<form aria-label="Checkout"></form>'))).toBe("form");
    expect(accessibleRole(mount("<section></section>"))).toBeUndefined();
    expect(accessibleRole(mount('<section aria-labelledby="title"><h2 id="title">Prices</h2></section>'))).toBe(
      "region",
    );
  });
});
