import {stressWords} from '../../lib/wordStress';
import './stress-reading.css';
export function StressReadingText({text,as='p',className=''}:{text:string;as?:'p'|'span';className?:string}) {
 const Tag=as;
 return <Tag className={`stress-reading-text ${className}`.trim()} aria-label={text}>{stressWords(text).map((word,index)=><span key={index} className="stress-reading-word">{word.prefix}{word.parts.map((part,i)=><span key={i}>{i>0&&<span className="stress-syllable-divider" aria-hidden="true">·</span>}<span className={i===word.stressIndex?'stress-reading-stressed':''}>{part}</span></span>)}{word.suffix}</span>)}</Tag>;
}
