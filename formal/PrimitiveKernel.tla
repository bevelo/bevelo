--------------------------- MODULE PrimitiveKernel ---------------------------
(*
  Formal specification of the @bevelo/core primitive kernel invariants:
    1. Controlled-field latching and live-key version isolation.
    2. Lifecycle state machine (asleep / awake / kept / disposed) under
       StrictMode double-invocation and <Activity mode="hidden"> release/re-keep.
    3. Input IME composition gating and cancelable onChange semantics.

  Model check with TLC:
    java -cp tla2tools.jar tlc2.TLC formal/PrimitiveKernel.tla -config formal/PrimitiveKernel.cfg
*)
EXTENDS Naturals, Sequences

CONSTANTS Values

ASSUME Values # {}

VARIABLES
  hostOpt,        \* Host controlled option ("none" or a value in Values)
  latched,        \* BOOLEAN: TRUE once host supplied a defined controlled option
  stateVal,       \* Current render-visible state value in Values
  liveVal,        \* Current live-only state value in {0, 1}
  version,        \* Monotonic render revision counter
  awake,          \* BOOLEAN: whether instance has woken
  kept,           \* BOOLEAN: whether adapter mount holds keep()
  disposed,       \* BOOLEAN: terminal disposed state
  hooksActive,    \* 0 or 1: active whenKept browser hooks
  composing,      \* BOOLEAN: IME composition active
  lastCanceled    \* BOOLEAN: whether last Input change callback called cancel()

vars == <<
  hostOpt, latched, stateVal, liveVal, version,
  awake, kept, disposed, hooksActive, composing, lastCanceled
>>

Init ==
  /\ hostOpt = "none"
  /\ latched = FALSE
  /\ \E v \in Values : stateVal = v
  /\ liveVal = 0
  /\ version = 0
  /\ awake = FALSE
  /\ kept = FALSE
  /\ disposed = FALSE
  /\ hooksActive = 0
  /\ composing = FALSE
  /\ lastCanceled = FALSE

\* Host passes a defined controlled option value
HostUpdateDefined(v) ==
  /\ ~disposed
  /\ hostOpt' = v
  /\ latched' = TRUE
  /\ IF stateVal # v
     THEN /\ stateVal' = v
          /\ version' = version + 1
     ELSE /\ UNCHANGED stateVal
          /\ IF v # hostOpt THEN version' = version + 1 ELSE UNCHANGED version
  /\ UNCHANGED <<liveVal, awake, kept, disposed, hooksActive, composing, lastCanceled>>

\* Host later passes undefined for the controlled prop: latch stays TRUE
HostUpdateUndefined ==
  /\ ~disposed
  /\ hostOpt' = "none"
  /\ UNCHANGED <<latched, stateVal, liveVal, version, awake, kept, disposed, hooksActive, composing, lastCanceled>>

\* Internal primitive set() on render field: blocked once controlled is latched
InternalSetRender(v) ==
  /\ ~disposed
  /\ ~latched
  /\ stateVal # v
  /\ stateVal' = v
  /\ version' = version + 1
  /\ UNCHANGED <<hostOpt, latched, liveVal, awake, kept, disposed, hooksActive, composing, lastCanceled>>

InternalSetRenderBlocked(v) ==
  /\ ~disposed
  /\ latched
  /\ UNCHANGED vars

\* Internal primitive set() on live-only field: never bumps render version
InternalSetLive(n) ==
  /\ ~disposed
  /\ n \in {0, 1}
  /\ liveVal # n
  /\ liveVal' = n
  /\ UNCHANGED <<hostOpt, latched, stateVal, version, awake, kept, disposed, hooksActive, composing, lastCanceled>>

\* Lifecycle transitions (wake / keep / release / dispose)
Wake ==
  /\ ~disposed
  /\ ~awake
  /\ awake' = TRUE
  /\ hooksActive' = IF kept THEN 1 ELSE 0
  /\ UNCHANGED <<hostOpt, latched, stateVal, liveVal, version, kept, disposed, composing, lastCanceled>>

Keep ==
  /\ ~disposed
  /\ kept' = TRUE
  /\ hooksActive' = IF awake THEN 1 ELSE 0
  /\ UNCHANGED <<hostOpt, latched, stateVal, liveVal, version, awake, disposed, composing, lastCanceled>>

Release ==
  /\ ~disposed
  /\ kept' = FALSE
  /\ hooksActive' = 0
  /\ UNCHANGED <<hostOpt, latched, stateVal, liveVal, version, awake, disposed, composing, lastCanceled>>

Dispose ==
  /\ ~disposed
  /\ disposed' = TRUE
  /\ kept' = FALSE
  /\ hooksActive' = 0
  /\ UNCHANGED <<hostOpt, latched, stateVal, liveVal, version, awake, composing, lastCanceled>>

\* IME & cancelable change transitions
CompStart ==
  /\ ~disposed
  /\ composing' = TRUE
  /\ UNCHANGED <<hostOpt, latched, stateVal, liveVal, version, awake, kept, disposed, hooksActive, lastCanceled>>

CompEnd ==
  /\ ~disposed
  /\ composing' = FALSE
  /\ UNCHANGED <<hostOpt, latched, stateVal, liveVal, version, awake, kept, disposed, hooksActive, lastCanceled>>

AttemptChange(v, canceled) ==
  /\ ~disposed
  /\ ~latched
  /\ lastCanceled' = canceled
  /\ IF ~canceled /\ stateVal # v
     THEN /\ stateVal' = v
          /\ version' = version + 1
     ELSE UNCHANGED <<stateVal, version>>
  /\ UNCHANGED <<hostOpt, latched, liveVal, awake, kept, disposed, hooksActive, composing>>

Next ==
  \/ \E v \in Values :
       \/ HostUpdateDefined(v)
       \/ InternalSetRender(v)
       \/ InternalSetRenderBlocked(v)
       \/ AttemptChange(v, FALSE)
       \/ AttemptChange(v, TRUE)
  \/ HostUpdateUndefined
  \/ \E n \in {0, 1} : InternalSetLive(n)
  \/ Wake
  \/ Keep
  \/ Release
  \/ Dispose
  \/ CompStart
  \/ CompEnd

Spec == Init /\ [][Next]_vars

\* --- Invariants ---

TypeOK ==
  /\ hostOpt \in Values \cup {"none"}
  /\ latched \in BOOLEAN
  /\ stateVal \in Values
  /\ liveVal \in {0, 1}
  /\ version \in Nat
  /\ awake \in BOOLEAN
  /\ kept \in BOOLEAN
  /\ disposed \in BOOLEAN
  /\ hooksActive \in {0, 1}
  /\ composing \in BOOLEAN
  /\ lastCanceled \in BOOLEAN

\* Once controlled is latched, it never unlatches even when hostOpt becomes "none".
ControlledLatchMonotonic == [][latched => latched']_vars

\* While a defined hostOpt is supplied, stateVal agrees with hostOpt.
ControlledConvergesToHostValue ==
  (hostOpt # "none") => (stateVal = hostOpt)

\* Browser hooks are active if and only if kept, awake, and not disposed.
HooksActiveIffKeptAndAwake ==
  (hooksActive = 1) <=> (kept /\ awake /\ ~disposed)

DisposedHasNoActiveHooks ==
  disposed => (~kept /\ hooksActive = 0)

\* Internal set() and canceled changes cannot mutate stateVal once latched or canceled.
ControlledNeverOverwrittenByInternalSet ==
  [][latched /\ hostOpt = hostOpt' => stateVal' = stateVal]_vars

CanceledChangePreservesValue ==
  [][\E v \in Values : AttemptChange(v, TRUE) => stateVal' = stateVal]_vars

=============================================================================
