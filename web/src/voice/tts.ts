// Text-to-speech with the browser's built-in voices. Phase 2 switches to pre-recorded question audio.

let voices: SpeechSynthesisVoice[] = []

function loadVoices() {
  if ('speechSynthesis' in window) voices = window.speechSynthesis.getVoices()
}
if ('speechSynthesis' in window) {
  loadVoices()
  window.speechSynthesis.onvoiceschanged = loadVoices
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const norm = (s: string) => s.replace('_', '-').toLowerCase()
  const want = norm(lang)
  return (
    voices.find((v) => norm(v.lang) === want && /google/i.test(v.name)) ??
    voices.find((v) => norm(v.lang) === want) ??
    voices.find((v) => norm(v.lang).startsWith(want.split('-')[0]))
  )
}

export const hasVoice = (lang: string) => Boolean(pickVoice(lang))

/** Speak and resolve when finished (or after a timeout, since some browsers never fire onend). */
export function speak(text: string, lang = 'hi-IN'): Promise<void> {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window) || !text) return resolve()
    let done = false
    const finish = () => {
      if (!done) {
        done = true
        resolve()
      }
    }
    const synth = window.speechSynthesis
    synth.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = lang
    const v = pickVoice(lang)
    if (v) u.voice = v
    u.rate = 0.95
    u.onend = finish
    u.onerror = finish
    synth.speak(u)
    window.setTimeout(finish, Math.min(15000, 2500 + text.length * 110))
  })
}

export function stopSpeaking() {
  if ('speechSynthesis' in window) window.speechSynthesis.cancel()
}
