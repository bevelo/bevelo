# SSR-stable ids (audit #15)

Several components generate ids from a module-level counter, so a server render and its
hydration produce different ids. Fix by making the id source explicit and overridable.

## Files: components + tests only
components/{field,collapsible,accordion,tabs,toggle-group,sortable,password-input,otp-input}.ts
and their tests.

## Contract
Every component that owns ids takes an `id` prop (text, default ""). When it is given, every
derived id is `${id}-<suffix>` and nothing is generated. When it is absent, keep the current
counter behaviour, so existing call sites do not change.

Rules for the generated path: the counter must stay module-level and deterministic per process
(do not switch to random or time), and the README-style note in each header must say
"pass `id` for a stable id in server-rendered output".

Per component, the ids that must follow the prop:
- field: controlId, labelId, describedBy (all already derived from one base)
- collapsible: trigger id, panel id
- accordion: per-item trigger/panel ids
- tabs: per-item tab/panel ids
- toggle-group: the group's own id when it owns one
- sortable: the instructions element id
- password-input: the hint id
- otp-input: the per-cell ids when it owns any

Tests (per component, >= 2): with `id` given, derived ids all start with it and are stable
across two instances (two instances with the same id must be documented as a host error —
assert the attribute values only); without `id`, ids are unique per instance.

Write ONLY the files listed. Never edit shared files (package.json of other packages, root
configs, src/index.ts of core, capabilities.json) or another agent's files. Verify with the
commands your spec gives, running only your files. A hanging test is your bug. No console/
process debug output. Report: files, tests added, decisions, deviations.