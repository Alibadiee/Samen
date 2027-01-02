/** What a note on the fridge can be about, with a way to begin. Small, real and for someone you know. */
export interface NoteIdea {
  en: string;
  start: string;
}

export const NOTE_IDEAS: readonly NoteIdea[] = [
  { en: 'Ask for something from the shop', start: 'Wil je straks ' },
  { en: 'Say what you will cook', start: 'Vanavond maak ik ' },
  { en: 'Say thank you for something small', start: 'Dank je wel voor ' },
  { en: 'Tell when you will be home', start: 'Ik ben vandaag om ' },
  { en: 'Plan something for the weekend', start: 'Zullen we zaterdag ' },
  { en: 'Tell something funny from today', start: 'Vandaag zag ik ' },
  { en: 'Ask how something went', start: 'Hoe was ' },
  { en: 'Say what you are looking forward to', start: 'Ik heb zin in ' },
  { en: 'Remind them of something', start: 'Vergeet niet ' },
  { en: 'Give a compliment', start: 'Ik vind het leuk dat je ' },
  { en: 'Say what you learned today', start: 'Vandaag heb ik geleerd dat ' },
  { en: 'Ask for help with something', start: 'Kun je me helpen met ' },
  { en: 'Explain why you are tired, or not at all tired', start: 'Ik ben moe, want ' },
  { en: 'Wish them a good day', start: 'Fijne dag! Ik hoop dat ' },
];
