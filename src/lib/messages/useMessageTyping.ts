import { useEffect, useRef, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth/AuthContext';

export function useMessageTyping(peerId: string | undefined) {
  const { user } = useAuth();
  const [remote, setRemote] = useState<{ peerId: string; typing: boolean } | null>(null);
  const activity = useRef<(() => void) | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!user?.id || !peerId) return;
    let live = true, inFlight = false, lastInput = 0, sequence = 0, lastSent = 0;
    const sessionId = crypto.randomUUID();
    async function exchange(force = false) {
      if (!live || (inFlight && !force)) return;
      const typing = document.visibilityState === 'visible' && lastInput > 0 && Date.now() - lastInput < 3_000;
      const requestSequence = ++sequence;
      lastSent = Date.now();
      inFlight = true;
      try {
        const result = await api<{ typing: boolean }>('/messages/typing', { auth: true, method: 'POST', body: { peerId, sessionId, sequence: requestSequence, typing } });
        if (live && requestSequence === sequence) setRemote({ peerId: peerId!, typing: document.visibilityState === 'visible' && result.typing });
      } catch { if (live && requestSequence === sequence) setRemote({ peerId: peerId!, typing: false }); }
      finally { if (requestSequence === sequence) inFlight = false; }
    }
    activity.current = () => { lastInput = Date.now(); if (Date.now() - lastSent >= 1_000) void exchange(); };
    stop.current = () => { lastInput = 0; void exchange(true); };
    const visibility = () => { lastInput = 0; if (document.hidden) setRemote(null); void exchange(true); };
    document.addEventListener('visibilitychange', visibility);
    void exchange();
    const timer = window.setInterval(() => { if (!document.hidden) void exchange(); }, 2_000);
    return () => {
      live = false; activity.current = null; stop.current = null;
      window.clearInterval(timer); document.removeEventListener('visibilitychange', visibility);
      void api('/messages/typing', { auth: true, method: 'POST', body: { peerId, sessionId, sequence: ++sequence, typing: false } }).catch(() => {});
    };
  }, [peerId, user?.id]);
  return { isTyping: Boolean(remote && remote.peerId === peerId && remote.typing), onTyping: () => activity.current?.(), stopTyping: () => stop.current?.() };
}
