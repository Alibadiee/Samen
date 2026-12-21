# 0006 Rule-based Dutch checker

Status: accepted, 2026-12-21

## Context
Weak-point practice and "where am I?" need mistakes tagged by grammar point (v2, de/het, zijn/hebben…), for every answer,
offline and free.

## Decision
`src/learn/checker.ts` compares the answer with the closest accepted answer: token multiset difference, pairing of
similar words, then rules per pair (articles, auxiliaries, participles, 't kofschip, plurals, adjective -e, separable
verbs, pronouns, er-constructions…) and a word-order analysis. In an exercise, a mistake also counts toward the
exercise's own tags of the same family.

## Measured
`npm run checker:eval` over every known mistake in the course (368: errorSpot items and grammar "common errors"):
96.7% name a right tag with exercise context, 67.7% blind. A separate set of 64 mistakes written after the rules
(`tests/fixtures/checker-heldout.json`): first run 59/64 with context, 50/64 blind; after one round of general fixes
63/64 and 58/64. Tests require ≥90% with context and ≥60%/80% blind.

## Limits
It explains differences from a known answer; it does not parse free text. Open writing goes to the AI marker when a key
is set, otherwise to the offline writing check.
