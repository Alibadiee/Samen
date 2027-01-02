# 0032. A partner who has to understand you

Date: 2027-01-02. Status: accepted.

## Context
The roleplay of a lesson went on whatever was typed when there was no key for Claude: "bla bla" met the goal and the next line
came. Just talk, made later, has a partner who has to understand something first. And a learner who started at house 18 got
talks, sentences and questions of the first houses in the evening, because every list began with the easiest.

## Decision
- Without a key, the roleplay of a lesson is a talk on the same screen (`src/learn/role.ts`, `LessonTalk`): the other person
  stands on a stage, asks again when nothing was understood, and help comes in steps. Understood is an answer that comes down
  to one of the examples, that shares a word that matters with one, or that is a sentence of at least three words in Dutch.
  A natural way to say it stands beside each answer.
- With a key for Claude the old screen stays, because Claude can take the conversation anywhere.
- Talks, ladders and real Dutch that were never done come from the learner's own level first, then below it. Left exercises
  of skipped houses come from the nearest house first.

## Consequences
- Two new parts for `audio:record`: `roles` (the example answers) and `models` (the example texts of the writing tasks),
  416 recordings, 26,700 letters. Until then the voice of the browser says them.
