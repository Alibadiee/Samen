# 0044. A wrong order is told where it breaks

Date: 2027-01-02

## Context

When all the words were right and only the order was not, the second try began with "The order is not there yet", and the
explanation was "The verb comes second" for about half of all mistakes, also where the verb stood in its place. A learner
who is told a rule that the sentence already keeps learns to distrust the rule.

## Decision

- `orderRule` compares the answer with the sentence and picks the first of these that is really broken: two words that
  belong together (een + cursus, op + tafel, te + werken), the place of the verb, the person after the verb, the verb at the
  end after omdat or dat, the second verb or the small part of a verb at the end, niet, small words that come early.
- It names the words in question. Where no rule is broken it only says which word comes after which, and nothing is filed
  under word order of the verb.
- It gives a question after the first wrong answer and the explanation after the second. "Hint" and the sentence gym use it.
- Which words are verbs and nouns comes from the course's own word lists.

## Consequences

It speaks only when every word is right. With a wrong word in the sentence the general marking explains, as before.
