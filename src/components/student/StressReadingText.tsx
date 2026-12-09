import {stressWords} from '../../lib/wordStress';
export function StressReadingText({text}:{text:string}) {
 return <p className="tra-reading-text" aria-label={text}>{stressWords(text).map((word,index)=><span key={index} className="tra-reading-word">{word.prefix}{word.parts.map((part,i)=><span key={i}>{i>0&&<span className="tra-syllable-divider" aria-hidden>·</span>}<span className={i===word.stressIndex?'tra-stressed':''}>{part}</span></span>)}{word.suffix}</span>)}</p>;
}
