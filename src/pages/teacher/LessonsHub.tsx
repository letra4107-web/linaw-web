import { DashboardHeader } from '../../components/dashboard/DashboardHeader';
import { TeacherReadingActivities } from './TeacherReadingActivities';
import { useSearchParams } from 'react-router-dom';



import Lessons from './Lessons';
import { TeacherHomework } from './TeacherHomework';
import './lessons-reference.css';

export default function LessonsHub() {
  const [searchParams, setSearchParams] = useSearchParams();
  const reading = searchParams.get('tab') === 'reading';
  const homework = searchParams.get('tab') === 'homework';
  return <div className="teacher-lessons-design">
    <DashboardHeader theme="teacher" name="tl-hero" ><p>MGA ARALIN</p><h1>Mga Aralin</h1><p>Magdisenyo ng mga aktibidad na angkop sa pangangailangan ng iyong mga mag-aaral.</p></DashboardHeader>
    <nav className="hw-tabs" aria-label="Mga ibinibigay ng guro"><button type="button" aria-pressed={reading} onClick={() => { const params = new URLSearchParams(searchParams); params.set('tab', 'reading'); setSearchParams(params); }}>Mga Gawain sa Pagbasa</button><button type="button" aria-pressed={!homework && !reading} onClick={() => { const params = new URLSearchParams(searchParams); params.delete('tab'); setSearchParams(params); }}>Mga Aralin</button><button type="button" aria-pressed={homework} onClick={() => { const params = new URLSearchParams(searchParams); params.set('tab', 'homework'); setSearchParams(params); }}>Takdang-Aralin</button></nav>
    {reading ? <TeacherReadingActivities /> : homework ? <TeacherHomework /> : <Lessons />}
  </div>;
}
