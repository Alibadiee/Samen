# 0015. Lighter lessons and fewer presses

Date: 2027-01-01. Status: accepted (Ali asked for five rounds of improvement, experience before features).

## Context
A choice took three presses: pick, Check, Continue. Grammar lessons had up to 37 steps, with up to ten of the same kind in a
row, after two explanations in a row. Since the characters came (ADR 0014) every task also swung into place at an angle,
because two animations in `base.css` were both called `step`.

## Decision
- One tap answers a choice. Tests and the placement test keep "Check", because they say nothing about a wrong tap.
- The last tile of a right sentence checks it. A wrong order still waits for "Check".
- After a right first answer without remarks the next task comes by itself after 1.1 seconds. Touching anything or pressing
  a key holds the screen, and Settings has a switch for the device.
- `lessonSteps` makes the lesson that is played from the one in the course file: at most 18 steps, kinds taking turns, at
  most three of one kind in a row, practice on a point right after its explanation, and writing or acting after the
  warm-up for it. Dictation and de/het get one question at most.
- What a lesson leaves out comes back on later evenings, in turn with what was done longest ago (`pickExercises`). Spread
  out and mixed, it is worth more there.

## Consequences
- A place kept in a longer lesson from before is finished in that form (`openLesson`).
- The course files are unchanged, so the choice can be changed in one function.
- A test fails when two animations have one name.
