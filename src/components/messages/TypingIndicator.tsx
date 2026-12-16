import './typing-indicator.css';

export function TypingIndicator({ name, active }: { name: string; active: boolean | undefined }) {
  return <div className="message-typing-slot" role="status" aria-live="polite" aria-atomic="true">
    {active && <span className="message-typing"><span className="message-typing-dots" aria-hidden="true"><i /><i /><i /></span><span>Nagta-type si {name}...</span></span>}
  </div>;
}
