// Yeni sipariş sesi. Dosya indirmemek için tarayıcıda üretilir.

import { recordAlertEvent } from "./alert-log"

let context: AudioContext | null = null

const REPEATS = 3
const REPEAT_EVERY_S = 1.1
const NOTES = [
  { frequency: 1046.5, at: 0 },
  { frequency: 1318.5, at: 0.16 },
  { frequency: 1568, at: 0.32 },
]
const NOTE_LENGTH_S = 0.6

/** Ses saatinin durumu; saat ilerlemiyorsa ses de çalmıyordur */
function audioState(audio: AudioContext) {
  const output = audio.getOutputTimestamp?.()
  return {
    audio: audio.state,
    audioTime: audio.currentTime,
    outputTime: output?.contextTime ?? null,
    outputAgeMs: output?.performanceTime ? Math.round(performance.now() - output.performanceTime) : null,
  }
}

/** Tarayıcılar sese ancak kullanıcı sayfaya dokunduktan sonra izin verir; her dokunuşta çağrılır. */
export function unlockOrderChime() {
  if (typeof AudioContext === "undefined") return
  if (!context) {
    const created = new AudioContext()
    context = created
    recordAlertEvent("audio-created", audioState(created))
    created.addEventListener("statechange", () => recordAlertEvent("audio-state", audioState(created)))
  }
  if (context.state !== "running") context.resume().catch(() => {})
}

/** Ses henüz açılmadıysa çalma, sayfaya ilk dokunuşa kadar bekler. */
export function playOrderChime() {
  unlockOrderChime()
  if (!context) return
  const audio = context
  recordAlertEvent("sound-requested", audioState(audio))

  const start = context.currentTime + 0.05
  for (let repeat = 0; repeat < REPEATS; repeat += 1) {
    for (const note of NOTES) {
      const at = start + repeat * REPEAT_EVERY_S + note.at
      const oscillator = context.createOscillator()
      const volume = context.createGain()
      oscillator.type = "triangle"
      oscillator.frequency.value = note.frequency
      volume.gain.setValueAtTime(0, at)
      volume.gain.linearRampToValueAtTime(0.45, at + 0.01)
      volume.gain.exponentialRampToValueAtTime(0.001, at + NOTE_LENGTH_S)
      oscillator.connect(volume).connect(context.destination)
      oscillator.start(at)
      oscillator.stop(at + NOTE_LENGTH_S)
      const isFirst = repeat === 0 && note === NOTES[0]
      const isLast = repeat === REPEATS - 1 && note === NOTES[NOTES.length - 1]
      if (isFirst) oscillator.onended = () => recordAlertEvent("first-note-ended", audioState(audio))
      if (isLast) oscillator.onended = () => recordAlertEvent("sound-ended", audioState(audio))
    }
  }
}
