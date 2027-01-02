# 0043. A wrong verb form gets its own rule

Date: 2027-01-02

## Context

A wrong verb form was explained by comparing two words. That often said too little ("agrees with the subject") and sometimes
something untrue: "lees" for "leest" was called a comparative, "verhuizt" a past participle. Before the second try the
learner only heard how many letters the answer has.

## Decision

- `verbRule` works the rule out from the verb, the subject and the tense of the exercise: who gets which ending, what the
  spelling does, where the ge- and the separable part go, -t or -d, and whether the verb is irregular.
- It is the push after the first wrong answer and the explanation after the second, and it is what "Hint" says. It does not
  contain the answer; a test goes through every exercise of the course.
- The mistake is filed under the subject of the exercise, so the practice of weak points is no longer sent the wrong way.
- In free sentences a missing or extra -t is marked as the present tense.

## Consequences

Where the rule cannot be worked out, the general marking speaks as before: future, conditional and passive forms.
Mistakes filed earlier under a wrong subject stay as they are.
