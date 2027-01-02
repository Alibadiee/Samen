# 0042. After a wrong answer, the words that held the right one

Date: 2027-01-02

## Context

A wrong answer about a conversation, a story, a chapter or a text showed only which option was right. The learner never
heard again what they had missed, and that moment is when it can be learned.

## Decision

- Every question says where its answer is (`from`): line numbers for conversations, stories and chapters, the exact words for
  a text. All 426 were chosen by reading the text, not by a rule. The content check refuses a line or quote that is not there.
- After a wrong answer those lines stand under the answer, in Dutch and, where there is one, in English. What was listened to
  is also said once more by the same voice.
- A right answer stays as short as it was.

## Consequences

A new question needs its `from`. Changing a text means its quotes change too; the check tells.
