# carousel — swipe navigation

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
c
a
r
o
u
s
e
l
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
c
a
r
o
u
s
e
l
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
 
S
w
i
p
e
 
l
e
f
t
/
r
i
g
h
t
 
o
n
 
t
h
e
 
r
e
g
i
o
n
 
m
o
v
e
s
 
t
o
 
t
h
e
 
n
e
x
t
/
p
r
e
v
i
o
u
s
 
s
l
i
d
e
,
 
u
s
i
n
g
 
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
 
s
w
i
p
e
 
d
o
e
s
 
n
o
t
h
i
n
g
 
(
t
h
e
 
p
a
g
e
 
s
c
r
o
l
l
s
)
.


-
 
W
h
i
l
e
 
a
 
h
o
r
i
z
o
n
t
a
l
 
p
o
i
n
t
e
r
 
g
e
s
t
u
r
e
 
i
s
 
i
n
 
p
r
o
g
r
e
s
s
,
 
a
u
t
o
p
l
a
y
 
p
a
u
s
e
s
 
(
a
d
d
 
i
t
 
a
s
 
a
 
r
e
a
s
o
n
,
 
n
o
t


 
 
a
s
 
a
 
r
e
p
l
a
c
e
m
e
n
t
 
f
o
r
 
t
h
e
 
e
x
i
s
t
i
n
g
 
f
o
c
u
s
/
h
o
v
e
r
/
c
o
n
t
r
o
l
 
r
e
a
s
o
n
s
)
 
a
n
d
 
r
e
s
u
m
e
s
 
w
h
e
n
 
i
t
 
e
n
d
s
 
o
r


 
 
i
s
 
c
a
n
c
e
l
l
e
d
.


-
 
T
h
e
 
t
r
a
c
k
 
m
a
y
 
f
o
l
l
o
w
 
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
 
f
o
r
 
f
e
e
d
b
a
c
k
:
 
t
r
a
n
s
l
a
t
e
 
b
y
 
t
h
e
 
c
u
r
r
e
n
t
 
d
e
l
t
a
,
 
c
l
a
m
p
e
d
 
t
o
 
a


 
 
s
l
i
d
e
'
s
 
w
i
d
t
h
,
 
a
n
d
 
s
e
t
t
l
e
 
o
n
 
r
e
l
e
a
s
e
 
(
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
:
 
s
e
t
t
l
e
 
i
m
m
e
d
i
a
t
e
l
y
)
.
 
K
e
e
p
 
i
t
 
s
i
m
p
l
e
 
a
n
d


 
 
d
e
t
e
r
m
i
n
i
s
t
i
c
:
 
t
h
e
 
s
e
t
t
l
e
 
m
u
s
t
 
g
o
 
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
 
`
a
n
i
m
a
t
e
`
/
s
c
h
e
d
u
l
e
r
 
p
a
t
h
 
t
h
e
 
s
l
i
d
e


 
 
t
r
a
n
s
i
t
i
o
n
 
a
l
r
e
a
d
y
 
u
s
e
s
.


-
 
A
 
t
a
p
 
d
o
e
s
 
n
o
t
h
i
n
g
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
g
 
d
o
e
s
 
n
o
t
 
b
l
o
c
k
 
t
h
e
 
b
u
t
t
o
n
s
.


-
 
E
x
p
o
s
e
 
`
s
w
i
p
e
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
 
t
o
 
o
p
t
 
o
u
t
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


S
w
i
p
e
 
l
e
f
t
 
a
d
v
a
n
c
e
s
,
 
s
w
i
p
e
 
r
i
g
h
t
 
g
o
e
s
 
b
a
c
k
 
(
w
i
t
h
 
l
o
o
p
 
b
o
t
h
 
w
a
y
s
)
,
 
a
 
v
e
r
t
i
c
a
l
 
s
w
i
p
e
 
d
o
e
s
 
n
o
t


m
o
v
e
,
 
a
 
t
a
p
 
d
o
e
s
 
n
o
t
h
i
n
g
,
 
a
u
t
o
p
l
a
y
 
p
a
u
s
e
s
 
d
u
r
i
n
g
 
t
h
e
 
g
e
s
t
u
r
e
 
a
n
d
 
r
e
s
u
m
e
s
 
a
f
t
e
r
,
 
`
s
w
i
p
e
=
{
f
a
l
s
e
}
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
,
 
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
 
s
e
t
t
l
e
s
 
i
m
m
e
d
i
a
t
e
l
y
,
 
a
n
d
 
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
 
d
e
l
t
a
 
i
s
 
r
e
f
l
e
c
t
e
d
 
i
n
 
t
h
e
 
t
r
a
c
k


t
r
a
n
s
f
o
r
m
 
w
h
i
l
e
 
d
r
a
g
g
i
n
g
.

Write ONLY the files listed. Never edit shared files, package.json, or another agent's files.
No new dependencies. A hanging test is your bug. No console/process debug output.
Report: files, tests, decisions, deviations.