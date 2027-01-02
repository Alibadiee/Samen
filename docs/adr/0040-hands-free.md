# 0040. Hands free: the gym and the car

Date: 2027-01-02. Status: accepted.

## What was asked

Ali asked for a gym mode and a driving mode: as little as possible on the screen, mostly hands-free, repeating by itself, with a picture, and just as useful without looking. He also could not tell what the tab "Our street" was for.

## Decisions

- One press on the home page starts either mode. The screen is dark and has one picture, one word with its meaning, and one large button; a press anywhere on the picture pauses too. The buttons of headphones, a steering wheel and the lock screen work as well.
- A drill is four items, at most one of them a whole phrase, in three rounds: hear and repeat, say it from the English, hear it in a sentence. Then the four before them come back once. It never ends by itself. In the car a conversation follows each drill.
- Everything on the screen is also said, the start of each round too. Nothing has to be read or pressed.
- Where the recordings are there, a drill is one file in the player of the phone, as in 0028, so it goes on with a locked phone or behind a map. The next file is made while one plays. Without a connection the last one repeats.
- For that the English has recordings too, in one British voice (`en-words`, `en-lines` in the recording script). Until a word has them, the drill runs line by line in the device's English voice and keeps the screen on.
- *Luister mee* stays, on the same page, for longer listening with whole conversations.
- The tabs have pictures. "Our street" is now "Lessons", which is what it holds; the houses stay as the drawing of the course.

Not tried in a real car, gym or on a locked phone.
