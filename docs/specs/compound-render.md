# render on the compound overlay families

Network works; install with `pnpm add` inside your package (never --offline). Sibling agents edit other files; write only the files named in your spec.

`render` works on every generated wrapper, but the compound `Menu`, `Popover`, `Tooltip` (and the
`ButtonGroup`) are hand-written React layers without it. Add it where it is meaningful.

## Files (yours)
- packages/react/src/compound/{menu,popover,tooltip}.tsx
- packages/react/src/button-group.tsx
- packages/react/test/compound-menu.test.tsx (add tests; keep existing)

## Work
- Each compound root accepts `render?: (props, state) => ReactNode` for the element it owns:
  `MenuTrigger` and `MenuSubTrigger` for the menu (the trigger is the host-visible element), the
  `Popover`/`Tooltip` trigger the same way. Where the component's DOM is owned by core (the panel),
  `render` does not apply - say so in the type and the docs rather than pretending.
- Spread the kit's attributes and listeners onto the host element exactly as the wrapper `render`
  path does (`reactAttributes` in describe.tsx), keep ARIA current, and keep the default element when
  `render` is absent.
- `ButtonGroup` gets `render` for its container.

## Acceptance
- A test per family: `render` receives the props, the host element replaces the default, keyboard
  activation still opens the menu/tooltip/popover, ARIA (`aria-haspopup`, `aria-expanded`) updates,
  and without `render` the DOM is unchanged.
- `pnpm --filter @ui-kit/react test` and typecheck twice.
- Do not edit component.tsx or primitive.tsx (another agent owns them); report if you need to.