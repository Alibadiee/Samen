# 0041. A weak or absent connection, and a screen that breaks

Date: 2027-01-02

## Context

Samen is practised on phones, in trains and with many releases a day. Three things could leave a learner with an empty page:
the app was only usable offline from the second visit; a connection that hangs kept the page waiting; and an error in one
screen took down the whole app.

## Decision

- The service worker saves the app's files when it is installed. A new version replaces the saved one only when all its files
  are here, and then the code of older versions is dropped.
- The page and the list of recordings come from the network, but after three seconds the saved copy is used. The late answer
  is still saved for next time.
- A recording that takes longer than five seconds is said by the device's voice. Without one, the app waits for the recording.
- A pile of flashcards fetches all its recordings when it starts.
- `Mishap` stands around every screen: when one breaks, the rest stays, with "Try again" and "To the start".

## Consequences

On a hanging connection a learner may see the previous version once more. Pictures and recordings that were never opened are
still missing offline; there the device's voice speaks.
