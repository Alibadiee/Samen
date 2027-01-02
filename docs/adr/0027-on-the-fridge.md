# 0027. Notes on the fridge

Date: 2027-01-02. Status: accepted (round eleven of the 24-hour upgrade).

## Context
Writing in the course was translating single sentences. Nobody read what the learners wrote, so there was no reason to say
something of their own. The two learners live together.

## Decision
- Partners can leave each other a short note in Dutch on the home page, 280 characters at most. The newest note hangs for two
  weeks. The other can hear it, tap its words, give it a heart and write back. Fourteen ideas help to begin.
- Nobody marks it. Samen only names words the course does not know, which may be a slip or just a rare word.
- Two new event types, `note` and `noteLiked`. The note travels to the partner in the street card (`src/account/street.ts`),
  which the server gives to a partner only, so the database stays as it is. Answers, mistakes and scores still do not travel.
- The first note of a day gives 10 XP.

## Consequences
- A note arrives with the next sync, within about a quarter of a minute when both have Samen open.
- Notes sound in the browser's voice.
- An app that is still open in an older version skips these events and reads them again after its update.
- Earlier notes stay in the writer's own history, but are not shown.
