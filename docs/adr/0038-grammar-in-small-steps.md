# 0038. Grammar in small steps

Date: 2027-01-02. Status: accepted.

## What was wrong

A grammar point was one long page: about 900 letters of explanation, a table of examples and a list of mistakes, with "Practise it" always in sight. Nothing was asked of the learner, and after that page the rule could not be found again. Of the 67 points, 30 had no Persian note and most of the others had one in English. Bold words inside a Dutch example turned the styles around in the rest of the paragraph.

## Decisions

- The explanation comes in two to five parts of at most half a phone screen, cut between sentences by `grammarParts`. The texts themselves do not change, so nothing has to be recorded again.
- Then the examples, to hear. Then the usual mistakes, now as a choice between the two sentences, with the reason after the choice. These choices are not kept or marked: this is the first meeting with the rule.
- "I know this" on the first part goes straight to the exercises.
- After a wrong answer "See the rule" opens the whole explanation under the exercise. Not in a unit test or a game.
- Every point has a note in Persian that compares with Persian, at the top of the first part. A test keeps them in Persian. They can still be switched off in Settings.
