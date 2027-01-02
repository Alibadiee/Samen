# 0035. Months of evenings

Date: 2027-01-02. Status: accepted.

## What was wrong

The evenings were simulated for nine months instead of six weeks. Two things only show after a while:

- **The same few things to say.** In the first month of hours there were 307 speaking exercises, made of 46 different ones. Four conversations came back four times each, six sentence ladders five times.
- **New words stopped for weeks.** No new words came while more than 20 were waiting. In an hour there is room for 80 reviews, so with a normal list of 50 the new words stood still although there was time. Lessons ran ahead of the words.

## Decisions

- **Sentences of your own words** (`src/learn/sentences.ts`). Every word has three recorded examples, and two of them were hardly ever seen. They become exercises: say it after the voice, fill in the word (with its first letter), or put a short sentence in order. Only words met before tonight, one sentence for each word, weak words first, and three weeks before a sentence returns. They take turns with the exercises of the course in "Speak" and in the mix.
- **Rest.** An exercise of the course has a week, a ladder ten days, a conversation two weeks. When all of a level were had lately, a new one of the next level comes.
- The **roleplay of a lesson** comes back as the conversation of the evening after two weeks.
- **New words follow the time there is.** All of them while the waiting words fit in the warm up, five while it is up to one and a half times as many, none above that.

## Result of the same simulation

First month: 332 things to say, 232 different. New words: 250 in the first month in place of 200, and about 150 a month in months two to five in place of about 120.

## Limits

The simulated learner answers at a fixed rate. Sentences to put in order have one right answer, so only sentences of four to seven words are used, with the capital and the full stop on the tiles.
