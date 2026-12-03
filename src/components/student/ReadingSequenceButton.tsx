import { useReadingSequence } from '../../lib/useReadingSequence';
import { getSyllableParts } from '../../lib/practiceSyllables';
import { SyllableKaraokeText } from '../SyllableKaraokeText';

export function ReadingSequenceButton({text, compact = false}: {text:string; compact?:boolean}) {
  const reading = useReadingSequence();
  const busy = reading.stage !== 'idle';
  return <span className={compact ? 'module-sequence-compact' : 'inline-flex flex-wrap items-center gap-2'}>
    <button type="button" className={compact ? 'module-card-listen' : 'rounded-full border px-4 py-2'} onClick={() => busy ? reading.stop() : void reading.play(text)} aria-label={busy ? 'Ihinto ang pagbasa' : `Pakinggan ang ${text}`}>
      {compact ? (busy ? '■' : '🔈') : (busy ? '■ Ihinto' : '🔈 Basahin nang malakas')}
    </button>
    {reading.stage === 'syllables' && <span className={compact ? 'module-sequence-guide' : 'module-sequence-guide-inline'}>
      <SyllableKaraokeText syllables={getSyllableParts(text)} text={text} activeIndex={reading.activeIndex} />
      <button type="button" className="module-sequence-skip" onClick={reading.skip}>Laktawan ang pantig</button>
    </span>}
    {reading.error && <span role="alert">{reading.error}</span>}
  </span>;
}
