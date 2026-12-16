import adminOwl from '../../assets/illustrations/owl-world/owl-laptop.png';
import readingOwl from '../../assets/illustrations/owl-world/owl-mascot.png';

export function AdminIllustration() {
  return <div className="admin-flat-scene admin-cartoon-scene" aria-hidden="true"><img src={adminOwl} alt="" /></div>;
}

export function AdminSidebarArt() {
  return <img className="admin-flat-sidebar-art" src={readingOwl} alt="" aria-hidden="true" />;
}
