export const emotes = {
  'the-double': { label: 'The Double', kind: 'Gesture', duration: 3.6, still: 2, wide: false },
  'bad-call': { label: 'Bad Call', kind: 'Prop scene', duration: 6.1, still: 2.4, wide: false },
  'office-menace': { label: 'Office Menace', kind: 'Prop scene', duration: 6.8, still: 5.4, wide: true },
  'wrong-chair': { label: 'Wrong Chair', kind: 'Prop scene', duration: 5.5, still: 4.7, wide: true },
  'couch-coma': { label: 'Couch Coma', kind: 'Prop scene', duration: 6.3, still: 5, wide: true },
  'sleep-anywhere': { label: 'Sleep Anywhere', kind: 'Gesture', duration: 5.2, still: 4.5, wide: false },
  crashout: { label: 'Crashout', kind: 'Gesture', duration: 4.8, still: 2.7, wide: true },
  'play-dead': { label: 'Play Dead', kind: 'Gesture', duration: 5.7, still: 4.5, wide: true },
} as const;

export type EmoteId = keyof typeof emotes;
export type EmoteSelection = { id: EmoteId };
export const emoteIds = Object.keys(emotes) as EmoteId[];
export const isEmoteId = (value: string): value is EmoteId => Object.hasOwn(emotes,value);
