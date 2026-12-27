// Yeni sipariş sesi. Dosya indirmemek için tarayıcıda üretilir.

let context: AudioContext | null = null

const REPEATS = 3
const REPEAT_EVERY_S = 1.1
const NOTES = [
  { frequency: 1046.5, at: 0 },
  { frequency: 1318.5, at: 0.16 },
  { frequency: 1568, at: 0.32 },
]
const NOTE_LENGTH_S = 0.6

/** Tarayıcılar sese ancak kullanıcı sayfaya dokunduktan sonra izin verir; her dokunuşta çağrılır. */
export function unlockOrderChime() {
  if (typeof AudioContext === "undefined") return
  context ??= new AudioContext()
  if (context.state !== "running") context.resume().catch(() => {})
}

/** Ses henüz açılmadıysa çalma, sayfaya ilk dokunuşa kadar bekler. */
export function playOrderChime() {
  unlockOrderChime()
  if (!context) return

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
    }
  }
}
