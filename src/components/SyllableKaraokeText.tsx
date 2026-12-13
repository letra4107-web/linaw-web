import type {CSSProperties} from 'react';
import { groupSyllables } from '../lib/groupSyllables';
import { stressWords } from '../lib/wordStress';
import './syllable-karaoke.css';

interface SyllableKaraokeTextProps {
  syllables: string[];
  activeIndex: number | null;
  colorVar?: string;
  alternateColorVar?: string;
  highlightDifficult?: boolean;
  text?: string;
}

export function SyllableKaraokeText({ syllables, activeIndex, colorVar = '--color-primary', alternateColorVar, highlightDifficult = false, text }: SyllableKaraokeTextProps) {
  const grouped = text ? groupSyllables(text, syllables) : null;
  if (text && !grouped) return <p className="syllable-karaoke" aria-label={text}>{text}</p>;
  const groups = grouped || [{ word: '', suffix: '', parts: syllables.map((part, index) => ({ text: part, index })) }];
  return (
    <p className={`syllable-karaoke${grouped && groups.length > 1 ? ' syllable-karaoke--sentence' : ''}`} aria-label={text || syllables.join('')} style={{'--reading-units':Math.max(5,syllables.join('').length+syllables.length*1.3)} as CSSProperties}>
      {grouped && text?.slice(0, text.search(/\p{L}/u))}
      {groups.map((group, groupIndex) => <span className="syllable-karaoke__word" key={groupIndex}>{groupIndex > 0 && ' '}{group.parts.map(({text: syllable, index: i}, partIndex) => {
        const syllableColor = i % 2 === 1 && alternateColorVar ? alternateColorVar : colorVar;
        const isStressed=stressWords(group.word)[0]?.stressIndex===partIndex;
        const isDifficult = highlightDifficult && (syllable.length >= 3 || /[bcdfghjklmnpqrstvwxyz]{2}/i.test(syllable));
        return <span key={i} className="syllable-karaoke__group">
          <span
            className="syllable-karaoke__chip" data-active={i===activeIndex||undefined} data-difficult={isDifficult||undefined} data-stressed={isStressed||undefined}
            style={
              i === activeIndex
                ? { backgroundColor: `var(${colorVar})`, color: 'white' }
                : isDifficult
                  ? { backgroundColor:'#ede7fb',color:'#40366f',boxShadow:'inset 0 0 0 2px #a99acb' }
                  : {
                    backgroundColor: `color-mix(in srgb, var(${syllableColor}) 25%, white)`,
                    // Keep inactive syllables dark and heavy against their light
                    // chips; the currently spoken syllable switches to white on
                    // the brand colour for the strongest possible contrast.
                    color: '#40366f',
                    boxShadow: `inset 0 0 0 2px color-mix(in srgb, var(${syllableColor}) 45%, white)`,
                  }
            }
          >
            {syllable}
          </span>
          {partIndex < group.parts.length - 1 && <span className="syllable-karaoke__divider" aria-hidden="true">-</span>}
        </span>;
      })}{group.suffix && <span className="syllable-karaoke__punctuation" aria-hidden="true">{group.suffix}</span>}</span>)}
    </p>
  );
}
