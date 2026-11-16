# Engine review: what was wrong, what was fixed

A review of phase 0-1, done by reading the implementations against the design
([MOTION-DND-ARCHITECTURE.md](./MOTION-DND-ARCHITECTURE.md)) rather than against their own
tests. Each finding below names the evidence, the fix, and — where it was not fixed — why not.

The rule the review held itself to: **a green suite is not evidence.** Every finding here was
found by asking "what does this formula do for an element that is not at the origin", "what
happens on the frame a segment lands", "what does a second call to this do", which is the class
of question a test written by the same person who wrote the code tends not to ask.

## Fixed

### 1. The layout box was wrong for any element scaled about a non-zero origin

`measure.ts` inverted an element's own transform as `x - e`, `width / |a|` — the top-left form.
The CSS default `transform-origin` is `50% 50%`, and for a scale about the centre the box moves by
**half the travel**, so every scaled element measured up to half its own size off. The old code
admitted the limit in a comment ("a documented limit of this formula, and the reason the scene's
default layout mode translates instead of scaling") — the comment made the bug visible and then
kept it.

A scale about origin `o` maps layout `p` to `o + s·(p − o) + t`, so the layout edge is
`painted − o·(1 − s) − t`. The fix reads `transform-origin` (percentages resolve against the
*layout* size, recovered by dividing the painted size by the scale), and applies that formula.
Four tests were added: a centre-origin scale, a top-left origin (the old formula is the special
case), a percentage origin resolving against the layout box rather than the painted one, and a
mirrored element.

Why it mattered beyond layout animation: the same function feeds `rectOf` for drag candidates, so
a scaled card was colliding with the wrong rect.

### 2. Two functions disagreed about what is measurable

`canMeasureLayout` accepted a mirrored (negative-scale) element while `layoutBoxOf` refused it —
so a caller that asked first was told "yes, measurable" and then handed the painted box anyway.
The rejection now lives in one place (`invertible`), and both functions read it. Rejected
alternative: keep two conditions in step by comment, which is how they drifted the first time.

### 3. A live-layer type shadowed a pure one

The controller's per-drag lifecycle event was also called `DragEvent`, which is the name of the
sensor's output that five modules already import. Two different facts, one name, in one package
barrel — the kind of collision that compiles until someone imports the wrong one. Renamed to
`DragLifecycleEvent`; the pure `DragEvent` is untouched.

## Verified, no change needed

- **The frame goes quiet.** The stage has two triggers that ask for a frame (the compute pass
  while a segment runs, the write pass when something was written).

  The settled sequence is: one frame that lands the segment and writes, one frame whose empty
  flush retires `will-change`, then silence — asserted by the "stops asking the loop for frames"
  test rather than argued. A write-triggered frame that never settles would have been an
  infinite loop, so this was checked by hand as well.
- **Interruption keeps velocity.** `track.sample` builds every new segment from
  `(value, velocity)`, and the test captures the segment input rather than the resulting value,
  so a regression that restarts from zero fails on the input, not on a rounded sample.
- **The pointer clock.** Velocity comes from `event.timeStamp` (the performance timeline, the
  same origin rAF hands out) with `performance.now()` as the fallback for synthetic events, so a
  test clock and a browser clock do not mix.
- **Measurement is lazy.** One capture-phase `scroll` listener on the document and one `resize`
  on the view, installed on the first read and removed on dispose — a cache nobody reads costs
  nothing.

## Recorded, deliberately not fixed yet

| finding | why it stays |
|---|---|
| `stage.rect()` measures directly instead of through a `RectCache` | nothing regresses: the dnd layer measures through the cache itself, and a stage-level cache is only worth adding when the scene (phase 5) needs it |
| reduced motion is sampled when a segment is *created*, not when the preference changes | the next intent change picks it up; upstream behaves the same, and a live toggle mid-spring is a policy question (does an in-flight positional animation land, or finish?) that belongs with the driver in phase 2 |
| `Track` has no `dispose()` | the unsubscribe is handed to the caller, so there is no leak; the contract grows `dispose` when the presence machine needs to end a track's subscribers |
| element resize does not invalidate the cache | the contract says scroll, resize (of the view) or an explicit call; observing every element is the dnd space's job, where it also knows which nodes matter |

## The habit this review is meant to install

Two of the three fixes were in code that had passing tests. Neither was reachable by adding an
assertion to an existing test — both needed the question "which element is this formula wrong
for?". The phase gates in the design document were written to ask that question up front
(exact value one frame after a reversal, a scrolled list that does not jump, an accelerated and a
JS trace that must match); these three were the ones that slipped past them.

## Fourth pass: what the merge and the coverage push found

### Fixed

**`publish()` and `notify()` iterated the live `Set`** — both carried a comment saying "iterate a copy
so a listener may unsubscribe without skipping the next one", and both iterated `listeners` itself.
Deleting a listener that has not been visited yet makes a `Set` skip it, so the promise in the comment
was false: a listener removed by an earlier listener in the same notification silently never heard the
event it was subscribed to. Fixed in `controller.ts` and `session.ts` with `[...listeners]`, and the
regression test was verified against the old code (it fails there, passes here) — the point of a
regression test is that it would have caught the thing.

**A test asserted animation without asking for a frame.** The coverage push added a test for the
inherited reduced-motion answer which changed an intent and then expected the value to move. It did not:
registering a track is not standing demand, so the intent was never read. The engine was right and the
test was wrong, which is worth writing down — it is exactly the mistake a host makes, and the fix
(`stage.request()` after a state change) is the contract, not a workaround.

### Recorded, not fixed

**`DragSnapshot.order` is `[]` on an idle controller.** Before the first drag has measured the list the
snapshot reports no order, and after a drop plus settle it reports the measured order — so "the order
the list would have" is not stable across idle states. Fixing it means measuring on `subscribe` or on
construction, which turns a passive read into a layout read at a moment the host did not ask for (and
outside a read pass). The current behaviour is pinned by a test with a comment, and the gap is written
here: a host that needs the order before the first drag should ask its own data, not the snapshot.

## Fifth pass: the two seams, and two defects the browser found

### Fixed while closing the gaps

**A flick was never a flick.** `pointerup` is a sample that does not move, so the velocity computed
from the last two samples is exactly zero. Every momentum consumer in the tree — the throw example, the
drag overlay's release, autoscroll — was receiving a release velocity of 0 from the most ordinary gesture
there is, and the unit suite could not see it because jsdom drives the pointer with synthetic timestamps
that a test author picks to be convenient. The tracker now keeps the last *movement's* velocity and decays
it over a 60ms stillness window, so a pointer that stops and then lifts reports a stop. Found by the
browser gate, not by reasoning.

**The experiments' slot names collided with the kit's examples.** `examples/styles/base.css` styles
generic slot names inside every `[data-example]` scope, and the experiments live in that scope, so a
throw card became a kit card. The screenshots made it obvious; no assertion was watching for it. Every
experiment slot is prefixed now (`m-`, `dnd-`, `c-`) and the gate asserts a measured width.

### Deliberately not fixed

**The scene's `land: false` freeze is a state a caller can forget.** After a freeze, `projecting` is
false, `settled()` has resolved and the loop is idle *while a transform is still on the element*. Any new
code path that reads "not projecting" as "at rest" loses the held offset silently. The honest options were
a mode flag the caller must remember anyway, or making freeze impossible; the flag is documented in the
module and here instead, because a paused picture is a real thing a host asks for during a transition that
another element is driving.

**A second `cancel()` cannot undo a freeze.** Nothing is projecting, so there is nothing to cancel; only a
commit, an unregister or a dispose clears the held transform. Recorded because "cancel twice" is exactly
what a host writes in a cleanup path.


### Fixed: the idle order

`DragSnapshot.order` was `[]` on an idle controller and the order the drag resolved after one, so a host
rendering "the order the list would have" had to special-case the first render. It is now derived from
three sources — the registry before any measurement, the last order this controller resolved after a drag,
and the pre-drag order after a cancel — with no measurement added: a row that arrives is appended in
registration order until the next measurement places it. The fix also removed a duplicated notion of order: the
controller now answers from its own resolved order instead of the session's `context.order`, which
`setItems` resets on every measurement and which had been making the idle snapshot disagree with the
`end` event that preceded it.

## Sixth pass: the three recorded gaps, closed

**WAAPI lane ownership.** A stage can now be told that something else owns a lane: `stage.claim(name)`
returns a release, the lane is skipped by both the compute and the write pass while claimed, and
`stage.adopt(name, value)` is the separate verb that puts the value the browser reached back into the
track, so the next state change travels from where the screen is. `createWaapiDriver` takes the stage
per *run* (one driver serves many elements), claims on acceleration, and adopts-then-releases on
completion, cancel and outside abort — including cancelling the forwards `fill`, which is the concrete
form of the "a later plain write silently loses" limitation. `createSvgStage` shares the same bookkeeping
through a new internal `live/lane.ts`, because two hand-written copies of the rule is exactly the
`measure.ts` failure mode this review exists to catch.

**Presence `detach` and notification.** `PresenceList.subscribe` hands out the entries array (same
identity `entries` returns) on membership, phase and order changes, so the React adapter can be
`useSyncExternalStore` instead of mirroring phases by hand; `detach(key)` removes an entry with no exit
animation, releases wait-mode holds, and disposes a stage the list owns (declared at attach, borrowed by
default because the React adapter builds its own).

**Scene freeze is visible.** `Scene.frozen` makes "a picture is held" a queryable state, and the header
now states the rule: at rest means `!projecting && !frozen`. `settled()` deliberately resolves anyway,
because presence must not wait forever on a held picture.
