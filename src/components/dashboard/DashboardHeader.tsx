import type { HTMLAttributes, ReactNode } from 'react';
import owl from '../../assets/illustrations/owl-world/owl-mascot.png';
import adminOwl from '../../assets/illustrations/owl-world/owl-laptop.png';
import teacher from '../../assets/illustrations/role-themes/teacher-guide.png';
import family from '../../assets/illustrations/role-themes/parent-family.png';
import './dashboard-header.css';

type Theme = 'admin' | 'teacher' | 'student' | 'parent';
interface Props extends HTMLAttributes<HTMLElement> {
  theme: Theme;
  name?: string;
  accessory?: ReactNode;
  overlay?: ReactNode;
}
const artwork: Record<Theme, string> = { admin: adminOwl, teacher, student: owl, parent: family };

/** One responsive banner layout; role palettes and existing cartoon art stay distinct. */
export function DashboardHeader({ theme, name, children, accessory, overlay, ...props }: Props) {
  return <header {...props} data-header-theme={theme} data-header-name={name} className="dashboard-header">
    <div className="dashboard-header-copy">{children}{accessory && <div className="dashboard-header-accessory">{accessory}</div>}</div>
    <div className="dashboard-header-art" aria-hidden="true"><span /><img src={artwork[theme]} alt="" fetchPriority="high" /></div>
    {overlay}
  </header>;
}
