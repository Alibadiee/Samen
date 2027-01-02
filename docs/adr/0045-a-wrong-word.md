# 0045. What is said about a wrong word

Date: 2027-01-02

## Context

After a wrong sentence the push was "One word is missing" or "Look again at “voo”", without a place and without saying that
a word was nearly right. The explanation afterwards was sometimes a rule that cannot hold: "een" agrees with the subject,
"station" without -e, "dat" as a past tense. They were guessed from the letters alone.

## Decision

- The push says where a word is missing ("after “spreek”"), that the start is right so far, or that a word is almost right
  and whether a letter is missing or too many.
- `wordRule` looks the words up in the word lists of the course. For de or het it names the noun ("“werk” is a het-word"),
  for a verb form the person, for two mixed-up words both meanings.
- A rule about verbs, adjectives, plurals or participles is taken back when the word is none of these, or when what was
  typed is no Dutch word and only a letter is off. Then it is spelling, also in what is counted as a weak point.

## Consequences

The checker itself stays free of the course, so the scripts can still use it alone. Basic nouns that are in no unit got
their de or het in a short list in `proofread.ts`.
