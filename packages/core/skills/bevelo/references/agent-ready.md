# Agent-ready interfaces

`@bevelo/core/agent` lets an agent operate the UI the way a user does — through the accessibility tree, not internals.

## The surface

- `snapshot(scope?)` — roles, names, leaf text, values, ARIA states, focus, and an `outline` of one line per node. Only a kit component's own node carries `component` and `actions`, the signatures `invoke` takes (`goTo(page: number)`). Refs are handles, not selectors.
- `query({ text, kind, within, limit })` / `await act(step | steps)` — find by words, then click/focus/press/type/invoke. Steps dispatch real DOM events the components already handle. `act` returns a promise that settles after the frameworks commit, so `changes` (`value`, `text`, `checked`, `added` with the node's `text`, ...) is what rendered. Calls run one at a time, in order.
- `observe(listener, { within })` — live change feed over kit components *and* host markup; batched per commit, `meta.source` is `"programmatic"` inside `act()` or the trusted-input modality otherwise.
- `createHistory({ within })` — journals `act()` calls; `undo()` re-issues inverse gestures and honestly reports what it cannot restore.
- `registerAgentTools(tools)` — merge host tool schemas into the surface; registers with `navigator.modelContext` (WebMCP) where offered.

## Rules that keep it honest

- Hidden, inert and `aria-hidden` subtrees are excluded — if the agent can't see it, users can't either; fix the markup, not the agent.
- Name every control (`aria-label` or a visible label) — the agent finds controls by name.
- Every refusal says why: `reason` plus a `message` a model can act on. A name matching several nodes is `ambiguous` with `candidates`; a name matching none is `unknown-target` with `suggestions`.
- A primitive publishes only the methods its definition declares in `agent.actions` (`{ goTo: { args: { page: "number" } }, toggle: {} }`; types `string`, `number`, `boolean`, `string[]`, `date`, `json`, a `?` suffix, or a list of literals). `invoke` checks arguments (`invalid-args` names the signature) and refuses a call that changed nothing and returned nothing as `no-effect`. A returned value comes back as `value`.
- Destructive actions can require `data-agent-confirm`, or an action's `confirm(args, api)`; an empty mark takes its text from the enclosing dialog's name and description. Menu items take `confirm`.
- Secret values report `[redacted]`: `data-agent-secret`, and password fields always, even after they are revealed as text.
- Give a shortcut `aria-keyshortcuts` and hide the drawn hint, so the control's name is its label alone.
- Component-specific undo grows through the optional `AgentContract` (`state()`/`restore()`) — gesture symmetry covers the rest.
