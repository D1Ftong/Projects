import type { NotificationSoundId } from "../notificationPrefs";

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  try {
    const Ctx =
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).AudioContext ??
      (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    if (!audioCtx) audioCtx = new Ctx();
    return audioCtx;
  } catch {
    return null;
  }
}

export function playNotificationSound(
  soundId: NotificationSoundId = "crystal",
  gainMultiplier = 1
): void {
  try {
    if (gainMultiplier <= 0) return;
    const g = Math.min(1, Math.max(0, gainMultiplier));
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    if (ctx.state !== "running") return;
    const t0 = ctx.currentTime;
    const playTone = (freq: number, start: number, dur: number, type: OscillatorType, peak = 0.045) => {
      const peakScaled = peak * g;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.value = 0.0001;
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.exponentialRampToValueAtTime(peakScaled, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.start(start);
      osc.stop(start + dur + 0.02);
    };
    switch (soundId) {
      case "pulse":
        playTone(740, t0, 0.13, "triangle", 0.04);
        playTone(880, t0 + 0.1, 0.14, "triangle", 0.045);
        break;
      case "echo":
        playTone(820, t0, 0.12, "sine", 0.045);
        playTone(820, t0 + 0.15, 0.12, "sine", 0.02);
        break;
      case "soft-bell":
        playTone(660, t0, 0.2, "sine", 0.03);
        playTone(1320, t0 + 0.02, 0.18, "sine", 0.012);
        break;
      case "digital":
        playTone(980, t0, 0.08, "square", 0.03);
        playTone(1240, t0 + 0.09, 0.08, "square", 0.026);
        break;
      case "crystal":
      default:
        playTone(880, t0, 0.11, "sine", 0.045);
        playTone(1175, t0 + 0.08, 0.1, "sine", 0.03);
        break;
    }
  } catch {
    /* ignore */
  }
}

