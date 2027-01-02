# 0030. Room to type, and the way on in view

Date: 2027-01-02. Status: accepted.

## Context
The same walk as in 0029, now through the talks, the sentence gym and the ends of lessons, on a phone. With the keyboard of
a phone open about 350 pixels are left. The name of the lesson and the bar took most of it, so the field that was typed in
was half hidden; on phones that lay the keyboard over the page, Check was under it. At the end of a lesson the button to
carry on was below the fold.

## Decision
- While a field is typed in and little of the screen is left, everything but the task, the field and the bar is hidden, and
  the bar stands on the keyboard (`src/ui/keyboard.ts`, `.typing` in `base.css`).
- After a lesson in the evening, the menu is hidden and *Carry on* is in view.
- The gym waits until the sentence has been said, and says which part was right.
- In a talk with more than one example answer, you choose the one you said.
- Filters without words are not shown.

## Consequences
- Tried in a browser with a small window, not with the keyboard of a real phone.
