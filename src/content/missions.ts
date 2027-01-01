import { PHRASES } from './phrases';
import type { LexemeEntry } from './schema';

/**
 * Small things to do in Dutch outside, one a day. The sentences are everyday phrases of the course, so they have been
 * recorded and come back in the reviews.
 */
export interface Mission {
  id: string;
  /** A file in `public/pics`. */
  pic: string;
  title: string;
  how: string;
  /** Phrases that help, as ids in phrases.json. */
  say: readonly string[];
}

/** From one word to a real conversation. */
export const MISSIONS: readonly Mission[] = [
  { id: 'bye', pic: 'receipt', title: 'Say goodbye in the shop', how: 'You get your receipt. Be the first to wish the cashier a nice day.', say: ['l-fijne-dag'] },
  { id: 'coffee', pic: 'hot-beverage', title: 'Order a coffee in Dutch', how: 'The whole order, from hello to thank you. Point if you have to, but keep talking Dutch.', say: ['l-doe-mij-maar', 'l-kan-ik-pinnen'] },
  { id: 'weather', pic: 'sun-behind-small-cloud', title: 'Talk about the weather', how: 'A neighbour, someone at the bus stop, a colleague at the coffee machine. Everyone has an opinion.', say: ['l-lekker-weertje'] },
  { id: 'seat', pic: 'train', title: 'Ask for a seat', how: 'On the train, in the canteen or in a café, also when you can see that it is free.', say: ['l-is-hier-vrij', 'l-mag-ik-even'] },
  { id: 'looking', pic: 'shopping-bags', title: 'Answer the shop assistant', how: 'They will ask if they can help you. Have your answer ready.', say: ['l-ik-kijk-even', 'l-alvast-bedankt'] },
  { id: 'where', pic: 'shopping-cart', title: 'Ask where something is', how: 'Choose one thing in the supermarket and do not look for it yourself. Ask.', say: ['l-mag-ik-iets-vragen', 'l-bedankt-voor'] },
  { id: 'weekend', pic: 'calendar', title: 'Ask about the weekend', how: 'Ask one person about their plans, and have an answer of your own.', say: ['l-wat-ga-je-doen', 'l-en-jij'] },
  { id: 'slower', pic: 'snail', title: 'Ask someone to slow down', how: 'Do not nod when you missed something. Ask. People like to help.', say: ['l-langzamer', 'l-nog-aan-het-leren'] },
  { id: 'again', pic: 'ear', title: 'Ask for it once more', how: 'The next time you do not catch a sentence, ask for it again in Dutch.', say: ['l-wat-zei-je', 'l-nog-een-keer'] },
  { id: 'advice', pic: 'cheese-wedge', title: 'Ask what is good', how: 'At the market, the baker or a restaurant. Then take what they say.', say: ['l-wat-raad-je-aan', 'l-goed-idee'] },
  { id: 'colleague', pic: 'office-building', title: 'Begin the day in Dutch', how: 'The first five minutes with one person are in Dutch. After that you may change.', say: ['l-hoe-gaat-het', 'l-gaat-wel'] },
  { id: 'react', pic: 'speech-balloon', title: 'React in Dutch', how: 'When someone tells you something today, answer with one of these, also if the talk is in English.', say: ['l-wat-leuk', 'l-wat-vervelend', 'l-echt-waar'] },
  { id: 'bill', pic: 'credit-card', title: 'Pay in Dutch', how: 'In a café or restaurant, ask for the bill and say how it was.', say: ['l-mag-ik-afrekenen', 'l-was-lekker'] },
  { id: 'word', pic: 'light-bulb', title: 'Ask for one word', how: 'Point at something you have no Dutch word for, and ask. Put the word in your own words tonight.', say: ['l-in-het-nederlands', 'l-zeg-ik-het-goed'] },
  { id: 'help', pic: 'handshake', title: 'Ask for a little help', how: 'A door, a machine, a form. A small thing is enough.', say: ['l-kun-je-helpen', 'l-hoe-werkt-dit'] },
  { id: 'work', pic: 'briefcase', title: 'Ask what someone does', how: 'Someone you have met but do not know well. Ask one more question after the answer.', say: ['l-wat-doe-je', 'l-bevalt-het'] },
  { id: 'evening', pic: 'house', title: 'One evening meal in Dutch', how: 'From sitting down to clearing the table, only Dutch. Hands and feet are allowed.', say: ['l-nederlands-praten', 'l-hoe-was-dag'] },
  { id: 'check', pic: 'check-mark-button', title: 'Check that you understood', how: 'Repeat in your own words what someone told you, and ask if it is right.', say: ['l-klopt-dat', 'l-wat-bedoel-je'] },
  { id: 'neighbour', pic: 'houses', title: 'Talk to a neighbour', how: 'Say hello and ask one question. Two minutes is a real conversation.', say: ['l-hoe-lang-hier', 'l-doe-de-groeten'] },
  { id: 'opinion', pic: 'person-raising-hand', title: 'Say what you think', how: 'Food, a film, a plan at work. Give your opinion and ask for theirs.', say: ['l-ik-vind', 'l-wat-vind-je'] },
  { id: 'plan', pic: 'busts-in-silhouette', title: 'Invite someone', how: 'A coffee, a walk. Make the whole appointment in Dutch.', say: ['l-zullen-we', 'l-wanneer-kun-je', 'l-hoe-laat-spreken'] },
  { id: 'phone', pic: 'telephone-receiver', title: 'Make a phone call', how: 'Ask when a shop is open, or make an appointment. Write your first sentence down before you call.', say: ['l-mag-ik-iets-vragen', 'l-langzamer'] },
  { id: 'story', pic: 'open-book', title: 'Tell what happened', how: 'Tell someone about your day or your last trip, five sentences long. Take your time.', say: ['l-even-denken', 'l-hoe-zal-ik-zeggen'] },
  { id: 'correct', pic: 'man-teacher', title: 'Ask to be corrected', how: 'Choose someone you trust and ask for one correction today.', say: ['l-verbeter-me', 'l-zeg-ik-het-goed'] },
];

/** When people answer in English, which they do. */
export const STAY_DUTCH = 'l-nederlands-praten';
export const phraseOf = (id: string): LexemeEntry => PHRASES.find((p) => p.id === id)!;
