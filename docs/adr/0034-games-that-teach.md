# 0034. Games that teach

Date: 2027-01-02. Status: accepted.

## What was wrong

Played on one phone, as a couple on a sofa would:

- In the word duel both got the same word, one after the other. The second player had just seen the answer.
- A screen "Ali is ready" came between all turns: twenty extra presses in a game of ten words.
- After a game there was a score and nothing else. What went wrong was gone.
- Questions came evenly from every unit, so a learner in unit 9 mostly got words from the first weeks.
- The roleplay showed the Dutch answers to both, asked one learner to mark the other, and had no end.
- Time spent reading the answer counted as thinking time in the duel.

## Decisions

- On one device each question is for one of the two. Games with turns have 16 questions, eight each. The button after an answer says whose turn it is; there is no screen in between.
- Half of the questions in a new game come from the last three units both have opened. New games have a seed that starts with `n-`; games that were already open keep their questions.
- Every game ends with "Say these once more": the right Dutch for what went wrong, to hear, with a star for words. Side by side both lists are shown. On two devices a player sees only their own list, also while waiting for the other.
- The roleplay has two rounds. One reads a line aloud, the other answers in their own words, and only then a good example appears and is heard. "Help me" shows it earlier. Nobody marks the other.
- The clock in a duel stops at "Check".
- On a phone the ride along the canal is shown at the end, so that the question fits on the screen.
- "Play again" starts another game at once for two on one device.
