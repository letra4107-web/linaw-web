export const DEFAULT_READING_ASSISTANT = {defaultReadingRate:1,slowReadingRate:0.75,feedbackAutoPlay:true};
export type ReadingAssistantSettings = typeof DEFAULT_READING_ASSISTANT;
let current = {...DEFAULT_READING_ASSISTANT};
export function setReadingAssistantSettings(value: Partial<ReadingAssistantSettings>) {
  // Older installations saved these former defaults globally. Treat them as
  // defaults, while preserving other explicit administrator selections.
  current={...DEFAULT_READING_ASSISTANT,...value,
    defaultReadingRate:value.defaultReadingRate===0.5?1:value.defaultReadingRate??1,
    slowReadingRate:value.slowReadingRate===0.4?0.75:value.slowReadingRate??0.75};
}
export function getReadingAssistantSettings() { return current; }
