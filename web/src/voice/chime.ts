// A short soft "ding" when the mic opens, so the person knows when to speak
// (answering too early cuts off the first syllable of short words like "हाँ").
let ctx: AudioContext | null = null

export function chime(kind: 'ready' | 'done' = 'ready') {
  try {
    ctx = ctx ?? new AudioContext()
    const now = ctx.currentTime
    const notes = kind === 'ready' ? [880, 1320] : [1320, 880]
    notes.forEach((freq, i) => {
      const osc = ctx!.createOscillator()
      const gain = ctx!.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const t0 = now + i * 0.09
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(0.08, t0 + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.12)
      osc.connect(gain).connect(ctx!.destination)
      osc.start(t0)
      osc.stop(t0 + 0.13)
    })
  } catch {
    /* audio not available: no chime */
  }
}
