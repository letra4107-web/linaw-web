import { ArrowRight, Check, LockKeyhole, Mic, Volume2 } from 'lucide-react';
import { syllabifyText } from '../../lib/practiceSyllables';
import { TTSButton } from '../a11y/TTSButton';
import { ReadingSequenceButton } from './ReadingSequenceButton';
import { stopReadingSequence } from '../../lib/useReadingSequence';
import { SlowTTSButton } from '../a11y/SlowTTSButton';
import { WordMeaning } from './WordMeaning';
import { ModuleLessonArtwork } from './ModuleLessonArtwork';
import { ReadingScene } from './ReadingScene';
import { moduleItemLocked, type ModuleReadingItem } from '../../lib/modulePresentation';
import { StressReadingText } from './StressReadingText';
import { hasExplicitStress } from '../../lib/wordStress';

export function ModuleReadingCards({ items, compact, busy, listeningFor, savingFor, onPractice }: {
  items: ModuleReadingItem[];
  compact: boolean;
  busy: boolean;
  listeningFor: string | null;
  savingFor: string | null;
  onPractice: (item:ModuleReadingItem)=>void;
}) {
  const current = items.findIndex((item,index)=>!item.completed&&!moduleItemLocked(items,index));
  return <section className={`module-reading-grid ${compact ? '' : 'module-reading-long'}`} aria-label="Mga babasahin sa modyul">
    {items.map((item,index)=>{
      const locked = moduleItemLocked(items,index);
      const active = index === current;
      return <article key={item.module_item_id} data-content-id={item.content_id} data-state={locked?'locked':item.completed?'completed':active?'current':'available'} className={`module-reading-card ${locked?'is-locked':item.completed?'is-completed':'is-available'} ${active?'is-current':''}`}>
        <div className="module-reading-card-head"><span className="module-item-number" aria-label={`Aralin ${index+1}`}>{item.completed&&!locked?<Check size={21} aria-hidden="true" />:index+1}</span><h2 aria-label={item.content_text}>{item.content_type === 'phonetic' ? item.content_text : syllabifyText(item.content_text)}</h2>
          {!locked&&<div className="module-card-audio" title={`Pakinggan: ${item.content_text}`}>{item.content_type === 'phonetic' ? <TTSButton text={item.content_text} rate={1} className="module-card-listen" ariaLabel={`Pakinggan ang ${item.content_text}`} /> : <ReadingSequenceButton text={item.content_text} compact />}</div>}
        </div>
        {!locked&&hasExplicitStress(item.content_text)&&<div className="module-stress-guide"><StressReadingText as="span" className="module-stress-reading" text={item.content_text}/><span className="module-stress-legend">May diin ang salungguhit na pantig.</span></div>}
        {compact ? <ModuleLessonArtwork text={item.content_text} type={item.content_type} /> : <ReadingScene text={item.content_text} />}
        {locked ? <><span className="module-item-padlock" aria-hidden="true"><LockKeyhole size={24} /></span><p className="module-item-next"><LockKeyhole size={14} aria-hidden="true" />Susunod na {item.content_type==='phonetic'?'tunog':'salita'}</p><p className="sr-only">Tapusin muna ang nakaraang aralin.</p></> : <>
          <p className="module-card-instruction"><Volume2 size={15} aria-hidden="true" />Basahin nang malakas</p>
          <button type="button" className="module-practice-button" onClick={()=>{stopReadingSequence();onPractice(item);}} disabled={busy && listeningFor!==item.content_id} aria-label={`${listeningFor===item.content_id?'Tapusin ang pagbasa':item.completed?'Ulitin':'Bigkasin'}: ${item.content_text}`}><Mic size={19} aria-hidden="true" /><span>{listeningFor===item.content_id?'Tapusin ang pagbasa':savingFor===item.content_id?'Sine-save…':item.completed?'Ulitin':'Bigkasin'}</span><ArrowRight size={19} aria-hidden="true" /></button>
          {item.completed&&<p className="module-item-completed"><Check size={14} aria-hidden="true" />Tapos na</p>}
          <details className="module-card-help"><summary>{item.content_type==='word'?'Kahulugan at tulong':'Tulong sa pagbigkas'}</summary><SlowTTSButton text={item.content_text} />{item.content_type==='word'?<WordMeaning word={item.content_text} compactControls />:<p>Pakinggan ang tunog, saka ulitin sa iyong sariling bilis.</p>}</details>
        </>}
      </article>;
    })}
  </section>;
}
