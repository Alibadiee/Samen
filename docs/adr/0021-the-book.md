# 0021. The book: one long story to read and hear

Date: 2027-01-01. Status: accepted (round two of the 24-hour upgrade).

## Context
The course had short texts with questions, each about something else. People who read a lot in a new language, with pleasure
and mostly words they know, learn words and grammar along the way. That needs a story worth coming back for.

## Decision
- *De brief in de fiets*: twenty chapters from A1.2 to B1, one story about Negar, Ali and their neighbours. Chapters grow from
  110 to 210 words and from the present tense to the past. The last lines of a chapter make you want the next one.
- Read it, or have it read aloud by one voice with the sentence marked. Tap any word for its meaning: words outside the course
  have their meaning in the chapter, and a test makes sure none is missing. English per paragraph only when asked.
- Three questions after a chapter, then an invitation to tell it again aloud, which is not marked.
- The bookmark is the first chapter not yet recorded (`book/<id>`), so it is the same on every device.
- In an evening of 45 minutes or more the second half begins with the chapter, one a day and at most one level above the
  lessons. "Not now" leaves it out. The end of every evening offers it for later.

## Consequences
- The chapters sound in the browser's voice until part `book` of `audio:record` is recorded (about 15,000 letters).
- A word mark no longer includes a closing quotation mark, everywhere in the app.
