// Adapted from UI SDK (https://github.com/vercel-labs/ui), Copyright 2026 Vercel, Inc., Apache-2.0. Modified by Bevelo contributors.
import {
  fromText,
  toText,
  TokenInput,
  TokenInputEditor,
  type TokenCodec,
  TokenInputToken,
  TokenInputTokenRemove,
} from "@bevelo/react/token-input";
import {
  type TriggerMenuDataItem,
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuHint,
  TriggerMenuItem,
  TriggerMenuList,
} from "@bevelo/react/trigger-menu";
import * as React from "react";
import { createRoot } from "react-dom/client";
import {
  pendingSelect,
  tokenInputFixture as f,
  tokenInputOptions,
  tokenTriggers,
} from "../../../../../e2e/conformance/fixtures/token-input";
import "../combobox/styles.css";
import "./styles.css";

// The codec text the specs read: a file token is `[@a.ts](file:src/a.ts)`.
const tokenPattern = /\[@([^\]]*)\]\((\w+):([^)]*)\)/g;
const codec: TokenCodec = {
  parse(text) {
    const parts: (string | { type: string; value: string; label: string })[] = [];
    let last = 0;
    for (const match of text.matchAll(tokenPattern)) {
      if (match.index > last) parts.push(text.slice(last, match.index));
      parts.push({ type: match[2]!, value: match[3]!, label: match[1]! });
      last = match.index + match[0].length;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
  },
  format: (token) => `[@${token.label}](${token.type}:${token.value})`,
};

function Fixture() {
  const { value, pending, fail, form, otherForm, controlled, disabled, readOnly, submitShortcut, tokenDeletion, copy } =
    tokenInputOptions();
  const [action, setAction] = React.useState("");
  const [submitted, setSubmitted] = React.useState("");
  const [triggers] = React.useState(tokenTriggers);
  const [initial] = React.useState(() => fromText(value, codec));
  const [current, setCurrent] = React.useState(initial);
  return (
    <div className="fixture">
      <button>Before</button>
      <form
        className="composer"
        aria-label={f.formLabel}
        onSubmit={(event) => {
          event.preventDefault();
          setSubmitted(String(new FormData(event.currentTarget).get(f.name)));
        }}
      >
        <TokenInput
          disabled={disabled}
          readOnly={readOnly}
          codec={codec}
          submitShortcut={submitShortcut}
          tokenDeletion={tokenDeletion}
          copy={copy}
          name={f.name}
          form={otherForm ? "other" : undefined}
          defaultValue={controlled ? undefined : initial}
          value={controlled ? current : undefined}
          onChange={(next, details) => {
            setCurrent(next);
            setAction(`${details.reason}:${toText(next, codec)}`);
          }}
          onSubmit={form ? undefined : (next) => setSubmitted(toText(next, codec))}
          renderToken={(token) => (
            <TokenInputToken className="token">
              {token.label}
              <TokenInputTokenRemove> ×</TokenInputTokenRemove>
            </TokenInputToken>
          )}
        >
          <label className="label" id="prompt-label">
            {f.label}
          </label>
          <TokenInputEditor aria-labelledby="prompt-label" className="editor" placeholder={f.placeholder} />
          <TriggerMenu
            triggers={triggers}
            onSelect={(_selected, details) =>
              pending && details.trigger === "@" ? pendingSelect({ fail }) : undefined
            }
          >
            <TriggerMenuHint className="hint" />
            <TriggerMenuContent className="popup list-popup">
              <TriggerMenuList>
                {(state) =>
                  (state.items as TriggerMenuDataItem[]).map((item) => (
                    <TriggerMenuItem
                      key={item.value}
                      value={item.value}
                      label={item.label}
                      disabled={item.disabled}
                      className="item"
                    >
                      {item.label}
                    </TriggerMenuItem>
                  ))
                }
              </TriggerMenuList>
            </TriggerMenuContent>
          </TriggerMenu>
        </TokenInput>
        <button type="submit">{f.submit}</button>
      </form>
      {otherForm && (
        <form
          id="other"
          aria-label="Other"
          onSubmit={(event) => {
            event.preventDefault();
            setSubmitted(`other:${new FormData(event.currentTarget).get(f.name)}`);
          }}
        />
      )}
      <textarea aria-label={f.scratch} />
      <button>After</button>
      <output role="status" aria-label="Last action">
        {action}
      </output>
      <output role="status" aria-label="Submitted">
        {submitted}
      </output>
    </div>
  );
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>,
  );
}

export { Fixture, mount };
