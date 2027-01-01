import type { SpokenLine } from './spoken';

/** Things to do with Dutch away from the screen: a treat for a week with enough evenings, and a question to ask each other. */

export interface Treat {
  /** A file in `public/pics`. */
  pic: string;
  name: string;
  nl: string;
  en: string;
}

export const TREATS: readonly Treat[] = [
  { pic: 'pancakes', name: 'pancakes for dinner', nl: 'Zullen we vanavond pannenkoeken bakken?', en: 'Shall we make pancakes tonight?' },
  { pic: 'popcorn', name: 'a film night', nl: 'Zullen we een Nederlandse film kijken?', en: 'Shall we watch a Dutch film?' },
  { pic: 'person-biking', name: 'a bike ride', nl: 'Zullen we een rondje fietsen?', en: 'Shall we go for a bike ride?' },
  { pic: 'pie', name: 'coffee with apple pie', nl: 'Zullen we koffie met appeltaart nemen?', en: 'Shall we have coffee and apple pie?' },
  { pic: 'game-die', name: 'a games night', nl: 'Zullen we een spelletje doen?', en: 'Shall we play a game?' },
  { pic: 'croissant', name: 'a long breakfast', nl: 'Zullen we zondag lang ontbijten?', en: 'Shall we have a long breakfast on Sunday?' },
  { pic: 'water-wave', name: 'a walk by the sea', nl: 'Zullen we dit weekend naar zee gaan?', en: 'Shall we go to the sea this weekend?' },
  { pic: 'cookie', name: 'fresh stroopwafels', nl: 'Zullen we verse stroopwafels halen op de markt?', en: 'Shall we get fresh stroopwafels at the market?' },
  { pic: 'pizza', name: 'a night without cooking', nl: 'Zullen we vanavond een pizza bestellen?', en: 'Shall we order a pizza tonight?' },
  { pic: 'framed-picture', name: 'a museum', nl: 'Zullen we naar een museum gaan?', en: 'Shall we go to a museum?' },
  { pic: 'cheese-wedge', name: 'drinks with cheese', nl: 'Zullen we iets drinken, met een stukje kaas erbij?', en: 'Shall we have a drink, with a bit of cheese?' },
  { pic: 'bouquet', name: 'flowers for the table', nl: 'Zullen we bloemen kopen voor op tafel?', en: 'Shall we buy flowers for the table?' },
];

export interface TableQuestion {
  nl: string;
  en: string;
  /** How the answer can begin. */
  start: string;
}

export const TABLE_QUESTIONS: readonly TableQuestion[] = [
  { nl: 'Hoe was je dag?', en: 'How was your day?', start: 'Mijn dag was …' },
  { nl: 'Wat was het leukste van vandaag?', en: 'What was the best part of today?', start: 'Het leukste was …' },
  { nl: 'Wat wil je dit weekend doen?', en: 'What do you want to do this weekend?', start: 'Dit weekend wil ik …' },
  { nl: 'Wat zullen we morgen eten?', en: 'What shall we eat tomorrow?', start: 'Ik heb zin in …' },
  { nl: 'Met wie heb je vandaag gepraat?', en: 'Who did you talk to today?', start: 'Ik heb met … gepraat.' },
  { nl: 'Welk Nederlands woord vind je mooi?', en: 'Which Dutch word do you find beautiful?', start: 'Ik vind … een mooi woord.' },
  { nl: 'Waar wil je een keer naartoe?', en: 'Where would you like to go some day?', start: 'Ik wil een keer naar …' },
  { nl: 'Waar heb je vandaag om gelachen?', en: 'What made you laugh today?', start: 'Ik heb gelachen om …' },
  { nl: 'Hoe laat moet je morgen opstaan?', en: 'What time do you have to get up tomorrow?', start: 'Ik moet om … opstaan.' },
  { nl: 'Wat vind je het lekkerste Nederlandse eten?', en: 'Which Dutch food do you like best?', start: 'Het lekkerste vind ik …' },
  { nl: 'Wat deed je vroeger graag?', en: 'What did you like doing when you were young?', start: 'Vroeger … ik graag.' },
  { nl: 'Wat moeten we deze week nog regelen?', en: 'What do we still have to sort out this week?', start: 'We moeten nog …' },
  { nl: 'Wie moeten we een keer uitnodigen?', en: 'Who should we invite some time?', start: 'We moeten … uitnodigen.' },
  { nl: 'Wat vind je leuk aan ons huis?', en: 'What do you like about our home?', start: 'Ik vind het leuk dat …' },
  { nl: 'Waar ben je deze week trots op?', en: 'What are you proud of this week?', start: 'Ik ben trots op …' },
  { nl: 'Wat was vandaag moeilijk?', en: 'What was difficult today?', start: 'Het moeilijkste was …' },
  { nl: 'Welk liedje zit er in je hoofd?', en: 'Which song is stuck in your head?', start: 'In mijn hoofd zit …' },
  { nl: 'Wat zou je doen met een vrije dag?', en: 'What would you do with a free day?', start: 'Ik zou …' },
  { nl: 'Wat mis je het meest van vroeger?', en: 'What do you miss most from the past?', start: 'Ik mis … het meest.' },
  { nl: 'Welke Nederlandse gewoonte vind je gek?', en: 'Which Dutch habit do you find odd?', start: 'Ik vind het gek dat …' },
  { nl: 'Waar kijk je naar uit?', en: 'What are you looking forward to?', start: 'Ik kijk uit naar …' },
];

const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

/** The treat of the week, Monday to Sunday. The same for everyone, so two people have one thing to look forward to. */
export const treatOf = (day: string): Treat => TREATS[Math.floor((dayNumber(day) + 3) / 7) % TREATS.length]!;
export const questionOf = (day: string): TableQuestion => TABLE_QUESTIONS[dayNumber(day) % TABLE_QUESTIONS.length]!;

export const togetherLines = (): SpokenLine[] => [...TREATS, ...TABLE_QUESTIONS].map(({ nl }) => ({ text: nl }));
