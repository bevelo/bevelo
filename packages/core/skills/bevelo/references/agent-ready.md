# Agent-ready interfaces

`@bevelo/core/agent` lets an agent operate the UI the way a user does — through the accessibility tree, not internals.

## The surface

- `snapshot({ within })` — roles, names, values, ARIA states, focus, kit component names and their actions. Refs are handles, not selectors.
- `query(text)` / `act(ref, action)` — find by words, then click/focus/press/type. Actions dispatch real DOM events the components already handle.
- `observe(listener, { within })` — live change feed over kit components *and* host markup; batched per commit, `meta.source` is `"programmatic"` inside `act()` or the trusted-input modality otherwise.
- `createHistory({ within })` — journals `act()` calls; `undo()` re-issues inverse gestures and honestly reports what it cannot restore.
- `registerAgentTools(tools)` — merge host tool schemas into the surface; registers with `navigator.modelContext` (WebMCP) where offered.

## Rules that keep it honest

- Hidden, inert and `aria-hidden` subtrees are excluded — if the agent can't see it, users can't either; fix the markup, not the agent.
- Name every control (`aria-label` or a visible label) — the agent finds controls by name.
- Destructive actions can require `data-agent-confirm`; secret values report `[redacted]`.
- Component-specific undo grows through the optional `AgentContract` (`state()`/`restore()`) — gesture symmetry covers the rest.
