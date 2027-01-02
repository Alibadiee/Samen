# 0037. A duel you can win

Date: 2027-01-02. Status: accepted.

## What was wrong

Real games ended with one or two right answers out of ten on both sides. The word duel drew from all words of the unit both had opened, so two beginners had to type words they had never seen. The quiz had the same fault with lessons not done yet.

## Decisions

- Who starts a game chooses the questions: words they have met, and exercises of lessons they have done. When there are too few, the next ones in the order of the course fill up, not any word of the unit. With two learners on one device, both must know it.
- The chosen ids travel with the game (`items` in the plan, under 1.5 KB; the server allows 2 KB). So both devices build the same game, also when they run different versions of Samen. Open games without `items` still work as before. No change in the database.
- In a duel a clue comes by itself after eight seconds: the first letter and the length, then the second and the third letter. Who knows the word at once scores more.
