import { TeacherReadingActivities } from './TeacherReadingActivities';
import { useSearchParams } from 'react-router-dom';
import { Heart, Lightbulb } from 'lucide-react';
import classroom from '../../assets/illustrations/owl-world/classroom-banner.png';
import teacher from '../../assets/illustrations/role-themes/teacher-guide.png';
import Lessons from './Lessons';
import { TeacherHomework } from './TeacherHomework';
import './lessons-reference.css';

export default function LessonsHub() {
  const [searchParams, setSearchParams] = useSearchParams();
  const reading = searchParams.get('tab') === 'reading';
  const homework = searchParams.get('tab') === 'homework';
  return <div className="teacher-lessons-design">
    <header className="tl-hero"><img className="tl-hero-background" src={classroom} alt="" aria-hidden="true" /><div className="tl-hero-copy"><p>MGA ARALIN</p><h1>Mga Aralin</h1><p>Magdisenyo ng mga aktibidad na angkop sa pangangailangan ng iyong mga mag-aaral.</p></div><span className="tl-hero-bulb" aria-hidden="true"><Lightbulb /></span><img className="tl-hero-teacher" src={teacher} alt="" aria-hidden="true" /><blockquote>Magandang<br /> aralin ngayon,<br /> mas magandang<br /> kinabukasan!<Heart aria-hidden /></blockquote><aside aria-hidden="true"><p>Magturo<br />Lumikha<br />Gumabay<br />Umunlad <span>♥</span></p></aside></header>
    <nav className="hw-tabs" aria-label="Mga ibinibigay ng guro"><button type="button" aria-pressed={reading} onClick={() => { const params = new URLSearchParams(searchParams); params.set('tab', 'reading'); setSearchParams(params); }}>Mga Gawain sa Pagbasa</button><button type="button" aria-pressed={!homework && !reading} onClick={() => { const params = new URLSearchParams(searchParams); params.delete('tab'); setSearchParams(params); }}>Mga Aralin</button><button type="button" aria-pressed={homework} onClick={() => { const params = new URLSearchParams(searchParams); params.set('tab', 'homework'); setSearchParams(params); }}>Takdang-Aralin</button></nav>
    {reading ? <TeacherReadingActivities /> : homework ? <TeacherHomework /> : <Lessons />}
  </div>;
}
