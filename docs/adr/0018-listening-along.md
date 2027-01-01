# 0018. Listening along, and more stories

Date: 2027-01-01. Status: accepted (round four of five, see 0015).

## Context
Everything in Samen needed eyes and hands. Two people with jobs have more time for their ears: cooking, walking, the train.
And real Dutch came in small doses: eight stories were seen within two weeks.

## Decision
- *Luister mee* (`src/learn/listen.ts`, `ListenAlong.tsx`) plays 5, 10 or 20 minutes after one press. Five words the learner
  has met, the shakiest first: Dutch, time to think, the meaning, the word and an example, time to say it. Then a conversation,
  first as it is and then line by line with the English. Then the same words from English to Dutch.
- The conversations are those of the units that are open and the stories of a fitting level. Someone who has met few words
  hears everyday phrases.
- The English comes from the device's own voice, and can be off. Then the second time is for saying the lines along.
- The screen shows the same in large letters, and stays on while it talks (Wake Lock), because browsers stop speaking on a
  locked phone.
- It is not rated: nobody can tell whether someone listened, so word schedules and the listening score stay as they are. The
  minutes do count as practice and for the row of days: `listened` on an `xpAwarded` event, one point a minute. Older
  versions ignore the field. Only time that it really played is counted.
- Eight new stories, sixteen in all: about one biscuit, diaries, late trains, payment requests, parcels for the neighbours,
  the doctor, a second-hand bike, and waiters who answer in English. They use what people say: *hoor*, *joh*, *klopt*, *laat maar*.

## Consequences
- Until more is recorded, most of it sounds in the browser's voice. `audio:record` includes the new stories.
- A phone in a pocket with the screen on uses more battery. Playing on a locked phone needs recordings for everything.
