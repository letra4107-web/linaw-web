export interface ReadingActivityItem {text:string;meaning:string;correctCompliment?:string;incorrectCompliment?:string;}
export interface ReadingActivity {id:string;title:string;teacher_id:string;section_id:string;section_name?:string;level:'Beginner'|'Intermediate'|'Advanced';activity_type:'word'|'phrase'|'sentence';delivery:'practice'|'homework';due_at:string|null;items:ReadingActivityItem[];created_at:string;}
export interface ReadingAttempt {id:string;activity_id:string;item_index:number;transcript?:string;accuracy:number;correct:boolean;created_at:string;}
export interface ActivityFeedback {accuracy:number;correct:boolean;guides:{word:string;syllables:string[];kind:string}[];stressAssessed:false;}
export const READING_LEVEL_OPTIONS=[{value:'Beginner',label:'Panimula'},{value:'Intermediate',label:'Katamtaman'},{value:'Advanced',label:'Mas mataas'}];
export const READING_TYPE_OPTIONS=[{value:'word',label:'Salita'},{value:'phrase',label:'Parirala'},{value:'sentence',label:'Pangungusap'}];
