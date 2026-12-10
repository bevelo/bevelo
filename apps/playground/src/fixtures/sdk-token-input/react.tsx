// @ts-nocheck -- ported source kit test fixture; it exercises adapter options UI Next does not expose yet.
import {
  fromText,
  toText,
  TokenInput,
  TokenInputEditor,
  TokenInputToken,
  TokenInputTokenRemove,
} from "@bevelo/react/token-input"
import {
  type TriggerMenuDataItem,
  TriggerMenu,
  TriggerMenuContent,
  TriggerMenuHint,
  TriggerMenuItem,
  TriggerMenuList,
} from "@bevelo/react/trigger-menu"
import * as React from "react"
import { createRoot } from "react-dom/client"
import {
  pendingSelect,
  tokenInputFixture as f,
  tokenInputOptions,
  tokenTriggers,
} from "../../../tests/fixtures/token-input"

function Fixture() {
  const { value, pending, fail, form, otherForm, controlled, ...options } =
    tokenInputOptions()
  const [action, setAction] = React.useState("")
  const [submitted, setSubmitted] = React.useState("")
  const [triggers] = React.useState(tokenTriggers)
  const [initial] = React.useState(() => fromText(value))
  const [current, setCurrent] = React.useState(initial)
  return (
    <div className="fixture">
      <button>Before</button>
      <form
        className="composer"
        aria-label={f.formLabel}
        onSubmit={(event) => {
          event.preventDefault()
          setSubmitted(String(new FormData(event.currentTarget).get(f.name)))
        }}
      >
        <TokenInput
          {...options}
          name={f.name}
          form={otherForm ? "other" : undefined}
          defaultValue={controlled ? undefined : initial}
          value={controlled ? current : undefined}
          onChange={(next, details) => {
            setCurrent(next)
            setAction(`${details.reason}:${toText(next)}`)
          }}
          onSubmit={form ? undefined : (next) => setSubmitted(toText(next))}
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
          <TokenInputEditor
            aria-labelledby="prompt-label"
            className="editor"
            placeholder={f.placeholder}
          />
          <TriggerMenu
            triggers={triggers}
            onSelect={(selected, details) =>
              pending && details.trigger === "@"
                ? pendingSelect({ fail })
                : undefined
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
            event.preventDefault()
            setSubmitted(
              `other:${new FormData(event.currentTarget).get(f.name)}`
            )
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
  )
}

function mount(root: HTMLElement) {
  createRoot(root).render(
    <React.StrictMode>
      <Fixture />
    </React.StrictMode>
  )
}

export { Fixture, mount }

// The playground harness metadata for this ported fixture.
export const example = {
  component: "sdk-token-input",
  framework: "react",
  variant: "sdk",
  title: "source kit fixture: token-input",
  source: "source-kit:apps/playground/src/fixtures/token-input/react.tsx",
};
