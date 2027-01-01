# 0016. Pictures of words, and characters who react

Date: 2027-01-01. Status: accepted (round two of five, see 0015).

## Context
A new word was only text: Dutch on the front, English on the back. The characters of ADR 0014 stood beside flashcards, but
on the many screens with a task nobody was there, and a right answer looked the same as the one before.

## Decision
- A word can name a picture (`pic`, a file in `public/pics`). 958 of the 1,280 words have one. Words for which a picture
  would mislead, such as *omdat* or *voornaam*, have none.
- The drawings are Microsoft's Fluent Emoji, flat style (MIT, licence beside the files). They are files and not emoji
  characters, so they look the same on every phone and laptop. Each is fetched when needed and kept for offline use.
- The picture stands on the front of a new word, so Dutch is tied to a thing and not only to English. A review that asks for
  the meaning shows it only on the back, because there it would give the answer away.
- After an answer one of the characters looks over the answer bar and says something short in Dutch: praise, or something
  kind after a mistake. At 3, 5, 10, 15... right in a row there is a small party. The count goes on through the whole evening.
- It adds no press and no waiting, is hidden from screen readers (the marking is already read out), stays still with
  reduced motion and is left out on very low screens.

## Consequences
- A new word can have a picture by naming a file in `public/pics`; a test fails for a missing or unused file.
- The row of right answers is not saved: it starts again when the app is opened.
