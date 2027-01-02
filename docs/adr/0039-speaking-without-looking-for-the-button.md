# 0039. Speaking without looking for the button

Date: 2027-01-02. Status: accepted.

## What was wrong

In a conversation on a phone "Say it" stood half under the edge of the screen, below the picture, what was said and the task. While the microphone was open nothing showed what it heard, it could not be stopped, and every turn needed a new press. A conversation with a press before each sentence does not feel like one.

## Decisions

- The way to answer (microphone and field) stands in the bar at the bottom of the screen, in conversations and when saying a part of a dialogue.
- The words appear while they are said. A second press means "that was it", for who does not want to wait for the silence. What was heard so far counts when the browser stops without a final answer.
- Once someone answers aloud, the microphone opens by itself on the next turns, after the other person has finished. Silence is then not an error. Typing turns it off until the button is pressed again. It never opens by itself before the first press in a conversation.
- It stops listening as soon as Samen itself speaks, so it does not hear its own voice.

Tried with a pretend microphone only, not with a real one.
