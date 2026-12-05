import { BookOpen, Heart, Sparkles } from 'lucide-react';
import teacherGuide from '../../assets/illustrations/role-themes/teacher-guide.png';
import './portal-design.css';

export function PortalSidebarNote({ role }: { role: 'parent' | 'teacher' }) {
  return <div className="portal-sidebar-note">
    {role === 'teacher' && <img className="portal-sidebar-character" src={teacherGuide} alt="" aria-hidden="true" />}
    <span className="portal-note-art" aria-hidden="true"><Sparkles /><BookOpen /><Heart /></span>
    <div><b>{role === 'parent' ? 'Kasama ka sa bawat hakbang' : 'Bawat aralin, may bagong simula'}</b><p>{role === 'parent' ? 'Maliit na suporta. Malaking pag-unlad.' : 'Gabay mo ang kanilang pagkatuto.'}</p></div>
  </div>;
}
