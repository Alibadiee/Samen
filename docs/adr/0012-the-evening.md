# 0012. The evening runs on a clock

Date: 2026-12-30. Status: accepted (Ali asked for a real one-hour evening and no codes in view).

## Context
"60 minutes" planned a fixed list of tasks that took about 24 minutes in the first week. Lessons ended the evening, places
were lost on Back and on a reload, and a lesson with 9% right lit a window like any other.

## Decision
- `src/learn/evening.ts` holds the evening: blocks (warm-up, new words, lesson, break, second part, speaking, mistakes, one
  more part, look back) that each end at a time on the clock of the evening. A block with little to do is over early and the
  next one gets its time, so the evening fills what was asked for. It is pure; `EveningRunner.tsx` shows it, and the
  simulation in `tests/learn/evening.test.ts` runs on the same functions.
- The clock counts time in view with some activity in the last 150 seconds (`usePracticeTime.ts`).
- The running evening is stored with the places in lessons (`samen.place.<profile>.evening`), so it syncs the same way and
  carries on after a reload or on another device. XP not yet written down is in it too (`owed`).
- Lessons pause at most every twelve steps (`partEnds`). Below 70% a `lessonCompleted` event carries `half: true` and the
  window is half lit; events without the field stay fully lit. A mistake put right on a second try counts for half.
- An hour has room for more lessons than ten new words a night can follow. After the first lesson of an evening, another one
  comes only while the words of the unit keep pace (`workFor`); otherwise half-lit lessons are repeated, or there is a mix of
  exercises done longest ago. Any lesson can still be opened from the street.
- New words stop while more than twenty reviews from earlier days are waiting.

## Consequences
- `planSession` and the old session screen are gone.
- Minutes per day no longer count a lesson's answers twice, so older days show fewer minutes than before.
- Screens are in the browser history (`src/ui/history.ts`): Back moves inside Samen.
