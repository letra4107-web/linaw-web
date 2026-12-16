import { DashboardHeader } from '../dashboard/DashboardHeader';
import { moduleBoardLabel, type ModuleReadingItem } from '../../lib/modulePresentation';

export function ModuleLessonHeader({ title, description, type, items }: { title:string; description:string|null; type:string; items:ModuleReadingItem[] }) {
  const completed = items.filter(item=>item.completed).length;
  const percentage = items.length ? Math.round(completed / items.length * 100) : 0;
  const label = moduleBoardLabel(title,type,items);
  return <DashboardHeader theme="student" name="module-lesson-hero" accessory={<>     <div className={`dashboard-module-label ${label.length > 5 ? 'is-long' : ''}`} aria-hidden="true"><span>{label}</span></div>
    <div className="dashboard-module-progress" role="progressbar" aria-label="Progreso sa modyul" aria-valuemin={0} aria-valuemax={items.length || 1} aria-valuenow={completed} aria-valuetext={`${completed} sa ${items.length} aralin ang natapos`}><span><i style={{width:`${percentage}%`}} /></span><strong>{completed}/{items.length}</strong></div> </>}>
    <p>Modyul sa pagbasa</p><h1>{title}</h1><p>{description || 'Basahin, pakinggan, at bigkasin ang bawat gawain sa iyong sariling bilis.'}</p>

  </DashboardHeader>;
}
