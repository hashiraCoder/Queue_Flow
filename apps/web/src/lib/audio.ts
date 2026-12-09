/**
 * Plays a gentle two-tone chime using the browser Web Audio API without
 * requiring any external audio files or backend assets.
 */
export function playNotificationChime(): boolean {
  if (typeof window === 'undefined') return false;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return false;

  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [
      { freq: 587.33, start: now, duration: 0.18 }, // D5
      { freq: 880.0, start: now + 0.14, duration: 0.3 }, // A5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, note.start);

      gain.gain.setValueAtTime(0.001, note.start);
      gain.gain.exponentialRampToValueAtTime(0.14, note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, note.start + note.duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(note.start);
      osc.stop(note.start + note.duration);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 800);
    return true;
  } catch {
    return false;
  }
}

export async function triggerBrowserTurnNotification(title: string, body: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  try {
    if (window.Notification.permission === 'granted') {
      new window.Notification(title, { body });
    }
  } catch {
    // Ignore blocked notification contexts (e.g. insecure origin or sandboxed frames)
  }
}
