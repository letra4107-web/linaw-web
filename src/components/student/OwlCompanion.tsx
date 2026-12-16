import { Sparkles, Star } from 'lucide-react';
import owlMascot from '../../assets/illustrations/owl-world/owl-mascot.png';
import './owl-companion.css';

/** Decorative 2D artwork; the surrounding HTML carries the readable content. */
export function OwlCompanion({ className = '' }: { className?: string }) {
  return <div className={`owl-companion ${className}`} aria-hidden="true">
    <span className="owl-companion-halo" />
    <Star className="owl-companion-star" size={24} fill="currentColor" />
    <Sparkles className="owl-companion-sparkles" size={28} />
    <img className="owl-companion-character" src={owlMascot} alt="" />
  </div>;
}
