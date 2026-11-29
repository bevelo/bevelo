import { useState } from "react";
import { TokenInput } from "@ui-kit/react";
import type { PrimitiveToken as Token } from "@ui-kit/core/token-input";
import type { ComponentDoc } from "../types";

const teams = ["design", "design system", "engineering", "accessibility", "api"] as const;

const fixed: readonly Token[] = [
  { id: "design", label: "design" },
  { id: "api", label: "api" },
];

export const doc: ComponentDoc = {
  name: "token-input",
  title: "Token input",
  description:
    "A field of committed chips plus one text input for the next one, with an optional suggestion listbox. The host owns the token list: the component reports the next list and renders what comes back, so a refused token never appears. Use it for tags, labels, recipients and filters.",
  spec: "APG: Combobox (listbox popup) with a token list",
  keyboard: [
    {
      keys: "Enter",
      does: "Commits the highlighted suggestion when the listbox is open, otherwise the typed text.",
    },
    { keys: ",", does: "Commits the typed text as a token, like Enter without a list." },
    {
      keys: "Backspace",
      does: "With an empty input, removes the last token. On a focused chip, removes that chip.",
    },
    { keys: "Delete", does: "On a focused chip, removes that chip." },
    {
      keys: "ArrowDown",
      does: "Opens the suggestion list, or moves the highlight to the next suggestion (wrapping to the first at the end).",
    },
    {
      keys: "ArrowUp",
      does: "Moves the highlight to the previous suggestion, wrapping to the last one at the start; does nothing while the list is closed.",
    },
    { keys: "Escape", does: "Closes the suggestion list." },
    {
      keys: "ArrowLeft ArrowRight Home End",
      does: "Move between the committed chips while a chip has focus: the chips are one roving group with a single tab stop.",
    },
  ],
  notes: [
    "The token list is the host's. A chip is only renderable if props.tokens contains it, so a host that refuses a token simply leaves it out of the next list.",
    "Ids are the host's identity for a token and the label is what shows. tokenIdFor(tokens, label) derives the same unique slug id these examples use.",
    "A duplicate label is ignored case-insensitively and the typed text stays in the input so the user can see it was not taken. onTokensChange is not called, so this refusal is invisible to the host's callbacks.",
    "Suggestions match case-insensitively anywhere in the label (substring, not prefix). An empty query matches nothing, so focusing an untouched field does not open the list.",
    "Tab reaches the chip group once — one chip carries tabindex=0 — and then the input. The chip's × button is tabindex=-1: it is pointer and assistive-technology reachable, never a second tab stop.",
    "The listbox id is generated per instance, and aria-controls and aria-activedescendant point at it.",
    "disabled blocks the input, the chips and the listbox. There is no read-only, invalid or loading state, and no form name or value, so a host renders its own label and validation message.",
    "onInputValueChange and onQueryChange fire with the same value on every edit; onQueryChange exists for hosts that only want to know the query.",
  ],
  examples: [
    {
      id: "token-input-basic",
      title: "Basic",
      description:
        "Two committed tokens and an uncontrolled input. Enter or comma commits what is typed; Backspace on an empty input removes the last token.",
      render() {
        const [tokens, setTokens] = useState<Token[]>([
          { id: "design", label: "design" },
          { id: "api", label: "api" },
        ]);
        return (
          <div className="stack">
            <TokenInput
              label="Labels"
              placeholder="Type a label and press Enter"
              tokens={tokens}
              onTokensChange={(next) => setTokens([...next])}
            />
            <p className="muted" data-log>
              {tokens.length} tokens: {tokens.map((token) => token.label).join(", ")}
            </p>
          </div>
        );
      },
    },
    {
      id: "token-input-suggestions",
      title: "Suggestions",
      description:
        "A suggestion list opens on the first matching character. Arrows move the highlight, Enter takes the highlighted suggestion, Escape closes the list.",
      render() {
        const [tokens, setTokens] = useState<Token[]>([]);
        return (
          <div className="stack">
            <TokenInput
              label="Teams"
              placeholder={'Try "des" or "ing"'}
              suggestions={teams}
              tokens={tokens}
              onTokensChange={(next) => setTokens([...next])}
            />
            <p className="muted" data-log>
              {tokens.length === 0
                ? "no teams chosen"
                : tokens.map((token) => token.label).join(", ")}
            </p>
          </div>
        );
      },
    },
    {
      id: "token-input-controlled-input",
      title: "Controlled input text",
      description:
        "inputValue makes the host own the text as well as the tokens, and onQueryChange reports every edit so a host can filter its own suggestion source.",
      render() {
        const [tokens, setTokens] = useState<Token[]>([{ id: "design", label: "design" }]);
        const [value, setValue] = useState("");
        const [queries, setQueries] = useState<string[]>([]);
        return (
          <div className="stack">
            <TokenInput
              label="Teams"
              placeholder="Type to see the query log"
              tokens={tokens}
              inputValue={value}
              suggestions={teams}
              onInputValueChange={setValue}
              onTokensChange={(next) => setTokens([...next])}
              onQueryChange={(query) => setQueries((all) => [...all.slice(-4), query])}
            />
            <p className="muted" data-log>
              queries: {queries.length === 0 ? "none yet" : queries.map((q) => "[" + q + "]").join(" ")}
            </p>
          </div>
        );
      },
    },
    {
      id: "token-input-duplicate",
      title: "A duplicate is refused",
      description:
        "\"design\" is already committed. Type \"Design\" and press Enter: onTokensChange is not called, the chip count does not change and the text stays in the field.",
      render() {
        const [tokens, setTokens] = useState<Token[]>([{ id: "design", label: "design" }]);
        return (
          <div className="stack">
            <TokenInput
              label="Labels"
              placeholder="Type Design and press Enter"
              tokens={tokens}
              suggestions={["Design", "design system"]}
              onTokensChange={(next) => setTokens([...next])}
            />
            <p className="muted" data-log>
              {tokens.length} tokens: {tokens.map((token) => token.label).join(", ")}
            </p>
          </div>
        );
      },
    },
    {
      id: "token-input-disabled",
      title: "Disabled",
      description:
        "A disabled field keeps its tokens visible but blocks the input, the chips and the listbox, and removes every tab stop inside it.",
      render() {
        return (
          <TokenInput
            label="Labels"
            tokens={fixed}
            suggestions={teams}
            placeholder="Disabled"
            disabled
          />
        );
      },
    },
  ],
};
