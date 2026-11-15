# drawer — drag to dismiss

The gesture recogniser lands in `@ui-kit/dnd` (src/gestures.ts) in this batch; you are writing
the component side against the contract below, which is fixed:

    createGestureRecognizer(options?) -> { handle(event): GestureResult | undefined;
      active(): boolean; reset(): void }
    GestureEvent = { type: "down"|"move"|"up"|"cancel"; pointerId: number; x: number; y: number;
      time: number; pointers?: number }
    GestureResult = { kind: "tap"|"long-press"|"swipe"|"drag"|"pinch"; start; end; delta;
      distance; direction?: "left"|"right"|"up"|"down"; velocity; scale?; durationMs }

Import it as `import { createGestureRecognizer } from "@ui-kit/dnd"` (the lead adds the export).
Timestamps come from `event.timeStamp` (a number the host already provides); never read a clock.

#
#
 
F
i
l
e
s


-
 
p
a
c
k
a
g
e
s
/
c
o
r
e
/
s
r
c
/
c
o
m
p
o
n
e
n
t
s
/
d
r
a
w
e
r
.
t
s
 
(
e
d
i
t
)


-
 
p
a
c
k
a
g
e
s
/
c
o
r
e
/
t
e
s
t
/
d
r
a
w
e
r
.
t
e
s
t
.
t
s
 
(
e
d
i
t
:
 
a
d
d
 
t
e
s
t
s
)




#
#
 
B
e
h
a
v
i
o
u
r


-
 
O
n
 
t
h
e
 
p
a
n
e
l
,
 
a
 
p
o
i
n
t
e
r
 
d
r
a
g
 
t
o
w
a
r
d
 
t
h
e
 
d
r
a
w
e
r
'
s
 
o
w
n
 
e
d
g
e
 
(
r
i
g
h
t
 
f
o
r
 
a
 
r
i
g
h
t
 
d
r
a
w
e
r
,
 
d
o
w
n
 
f
o
r


 
 
a
 
b
o
t
t
o
m
 
d
r
a
w
e
r
,
 
e
t
c
.
)
 
m
o
v
e
s
 
t
h
e
 
p
a
n
e
l
 
w
i
t
h
 
t
h
e
 
p
o
i
n
t
e
r
 
(
i
n
l
i
n
e
 
t
r
a
n
s
f
o
r
m
)
 
a
n
d
 
d
i
s
m
i
s
s
e
s
 
i
t


 
 
w
h
e
n
 
r
e
l
e
a
s
e
d
 
p
a
s
t
 
a
 
t
h
r
e
s
h
o
l
d
 
(
`
d
i
s
m
i
s
s
T
h
r
e
s
h
o
l
d
`
,
 
n
u
m
b
e
r
 
i
n
 
p
x
,
 
d
e
f
a
u
l
t
 
9
6
)
 
o
r
 
w
i
t
h
 
e
n
o
u
g
h


 
 
v
e
l
o
c
i
t
y
 
(
t
h
e
 
r
e
c
o
g
n
i
s
e
r
'
s
 
s
w
i
p
e
)
.
 
A
 
d
r
a
g
 
t
h
e
 
o
t
h
e
r
 
w
a
y
 
i
s
 
i
g
n
o
r
e
d
 
(
c
l
a
m
p
e
d
 
a
t
 
0
)
.


-
 
`
s
w
i
p
e
T
o
D
i
s
m
i
s
s
`
 
(
b
o
o
l
e
a
n
,
 
d
e
f
a
u
l
t
 
t
r
u
e
)
 
o
p
t
s
 
o
u
t
.
 
`
d
i
s
m
i
s
s
i
b
l
e
:
 
f
a
l
s
e
`
 
a
l
s
o
 
d
i
s
a
b
l
e
s
 
i
t
.


-
 
D
i
s
m
i
s
s
a
l
 
g
o
e
s
 
t
h
r
o
u
g
h
 
t
h
e
 
s
a
m
e
 
m
a
c
h
i
n
e
 
p
a
t
h
 
a
s
 
E
s
c
a
p
e
 
(
r
e
p
o
r
t
s
 
`
o
n
O
p
e
n
C
h
a
n
g
e
(
f
a
l
s
e
,
 
r
e
a
s
o
n
)
`


 
 
w
i
t
h
 
a
 
n
e
w
 
r
e
a
s
o
n
 
`
"
s
w
i
p
e
"
`
)
;
 
t
h
e
 
t
r
a
n
s
f
o
r
m
 
i
s
 
c
l
e
a
r
e
d
 
o
n
 
c
l
o
s
e
 
a
n
d
 
o
n
 
c
a
n
c
e
l
.


-
 
R
e
d
u
c
e
d
 
m
o
t
i
o
n
:
 
n
o
 
t
r
a
n
s
f
o
r
m
 
f
o
l
l
o
w
i
n
g
,
 
b
u
t
 
t
h
e
 
t
h
r
e
s
h
o
l
d
 
d
e
c
i
s
i
o
n
 
s
t
i
l
l
 
w
o
r
k
s
 
o
n
 
r
e
l
e
a
s
e
.




#
#
 
T
e
s
t
s
 
(
>
=
 
8
 
n
e
w
)


D
r
a
g
 
p
a
s
t
 
t
h
e
 
t
h
r
e
s
h
o
l
d
 
d
i
s
m
i
s
s
e
s
 
w
i
t
h
 
r
e
a
s
o
n
 
s
w
i
p
e
;
 
a
 
s
h
o
r
t
 
d
r
a
g
 
s
n
a
p
s
 
b
a
c
k
 
a
n
d
 
s
t
a
y
s
 
o
p
e
n
;


v
e
l
o
c
i
t
y
 
p
a
s
t
 
t
h
e
 
t
h
r
e
s
h
o
l
d
 
d
i
s
m
i
s
s
e
s
;
 
`
s
w
i
p
e
T
o
D
i
s
m
i
s
s
=
f
a
l
s
e
`
 
i
g
n
o
r
e
s
 
t
h
e
 
d
r
a
g
;
 
`
d
i
s
m
i
s
s
i
b
l
e
:


f
a
l
s
e
`
 
i
g
n
o
r
e
s
 
i
t
;
 
a
 
v
e
r
t
i
c
a
l
 
d
r
a
w
e
r
 
d
r
a
g
s
 
d
o
w
n
,
 
a
 
l
e
f
t
 
d
r
a
w
e
r
 
d
r
a
g
s
 
l
e
f
t
;
 
t
h
e
 
t
r
a
n
s
f
o
r
m
 
i
s


c
l
e
a
r
e
d
 
a
f
t
e
r
 
c
l
o
s
e
;
 
r
e
d
u
c
e
d
 
m
o
t
i
o
n
 
d
o
e
s
 
n
o
t
 
w
r
i
t
e
 
a
 
t
r
a
n
s
f
o
r
m
 
b
u
t
 
s
t
i
l
l
 
d
i
s
m
i
s
s
e
s
.

Write ONLY the files listed. Never edit shared files, package.json, or another agent's files.
No new dependencies. A hanging test is your bug. No console/process debug output.
Report: files, tests, decisions, deviations.