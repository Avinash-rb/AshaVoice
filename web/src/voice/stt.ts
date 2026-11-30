// Speech-to-text with the browser's built-in recognition (Chrome / Edge). No API key.
// Chrome sends the audio to Google's speech service to transcribe it (Phase 3: our own model).
//
// Short answers ("हाँ", "नहीं") are the hard case for browser recognition:
//  - Chrome often produces only an interim (draft) result for a one-word answer and then ends
//    the session without a final one. We keep the last draft and use it.
//  - The right word is often the 2nd or 3rd guess, so we ask for 5 alternatives and send all
//    of them; the server picks the first one the rules can read.
//  - The first syllable is lost if the person starts speaking before the mic is really open,
//    so callers get onReady (play a chime, show "बोलिए") when audio capture has started.

/* eslint-disable @typescript-eslint/no-explicit-any */
const SR: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition

export const sttSupported = (): boolean => Boolean(SR)

const isAndroid = /android/i.test(navigator.userAgent)

export type SttError = 'not-supported' | 'not-allowed' | 'no-mic' | 'network' | string

export interface Heard {
  text: string
  alternatives: string[]
}

export interface OnceHandlers {
  onInterim?: (text: string) => void
  onReady?: () => void // audio capture started: the person can speak now
  onSpeech?: () => void // the browser detected speech
}

/** Listen for one answer. Resolves with the best text ('' if nothing was heard) and alternatives. */
export function listenOnce(lang: string, h: OnceHandlers = {}, maxMs = 12000): { promise: Promise<Heard>; stop: () => void } {
  if (!SR) return { promise: Promise.reject(new Error('not-supported')), stop: () => {} }
  const rec = new SR()
  rec.lang = lang
  rec.interimResults = true
  rec.continuous = false
  rec.maxAlternatives = 5
  let finalText = ''
  let lastInterim = ''
  const alts = new Set<string>()
  let done = false
  let timer: number | undefined

  const promise = new Promise<Heard>((resolve, reject) => {
    const finish = (err?: string) => {
      if (done) return
      done = true
      window.clearTimeout(timer)
      if (err) return reject(new Error(err))
      const text = (finalText || lastInterim).trim()
      alts.delete(text)
      resolve({ text, alternatives: [...alts].filter(Boolean).slice(0, 6) })
    }
    rec.onaudiostart = () => h.onReady?.()
    rec.onspeechstart = () => h.onSpeech?.()
    rec.onresult = (e: any) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        if (r.isFinal) {
          finalText += ` ${r[0].transcript}`
          for (let k = 1; k < r.length; k++) alts.add(String(r[k].transcript).trim())
        } else {
          interim += r[0].transcript
          for (let k = 1; k < r.length; k++) alts.add(String(r[k].transcript).trim())
        }
      }
      if (interim.trim()) lastInterim = `${finalText} ${interim}`.trim()
      h.onInterim?.(`${finalText} ${interim}`.trim())
    }
    rec.onnomatch = () => finish()
    rec.onerror = (e: any) => {
      if (e.error === 'no-speech' || e.error === 'aborted') finish()
      else if (e.error === 'not-allowed' || e.error === 'service-not-allowed') finish('not-allowed')
      else if (e.error === 'audio-capture') finish('no-mic')
      else finish(e.error)
    }
    rec.onend = () => finish()
    try {
      rec.start()
    } catch (err) {
      finish(String(err))
    }
    timer = window.setTimeout(() => {
      try {
        rec.stop()
      } catch {
        /* ignore */
      }
    }, maxMs)
  })

  return {
    promise,
    stop: () => {
      try {
        rec.abort()
      } catch {
        /* ignore */
      }
    },
  }
}

export interface ListenerHandlers {
  onFinal: (text: string) => void
  onInterim?: (text: string) => void
  onActive?: (active: boolean) => void
  onSpeech?: (speaking: boolean) => void
  onError?: (err: SttError) => void
}

/** Keeps listening until stop(). Restarts recognition automatically when the browser ends it. */
export class Listener {
  private rec: any = null
  private active = false
  private pending = '' // last interim text not yet confirmed as final

  constructor(private lang: string, private h: ListenerHandlers) {}

  start() {
    if (!SR) {
      this.h.onError?.('not-supported')
      return
    }
    this.active = true
    this.spawn()
  }

  stop() {
    this.active = false
    try {
      this.rec?.stop()
    } catch {
      /* ignore */
    }
    this.h.onActive?.(false)
  }

  private flushPending() {
    // A session that ended with only a draft still heard something: keep it.
    if (this.pending.trim()) this.h.onFinal(this.pending.trim())
    this.pending = ''
  }

  private spawn() {
    const rec = new SR()
    this.rec = rec
    rec.lang = this.lang
    rec.interimResults = true
    // Android Chrome repeats results in continuous mode, so use short sessions there.
    rec.continuous = !isAndroid
    rec.maxAlternatives = 1

    rec.onspeechstart = () => this.h.onSpeech?.(true)
    rec.onspeechend = () => this.h.onSpeech?.(false)
    rec.onresult = (e: any) => {
      let interim = ''
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i]
        const text = String(r[0].transcript).trim()
        if (r.isFinal) {
          this.pending = ''
          if (text) this.h.onFinal(text)
        } else {
          interim += `${text} `
        }
      }
      this.pending = interim
      this.h.onInterim?.(interim.trim())
    }
    rec.onerror = (e: any) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        this.active = false
        this.h.onError?.('not-allowed')
      } else if (e.error === 'audio-capture') {
        this.active = false
        this.h.onError?.('no-mic')
      } else if (e.error === 'network') {
        this.h.onError?.('network')
      }
    }
    rec.onend = () => {
      this.flushPending()
      this.h.onInterim?.('')
      this.h.onSpeech?.(false)
      if (this.active) {
        window.setTimeout(() => this.active && this.spawn(), 150)
      } else {
        this.h.onActive?.(false)
      }
    }
    try {
      rec.start()
      this.h.onActive?.(true)
    } catch {
      /* already started */
    }
  }
}

export function sttErrorText(err: string): string {
  switch (err) {
    case 'not-supported':
      return 'This browser has no speech recognition. Use Chrome, or type / tap the answers.'
    case 'not-allowed':
      return 'Microphone permission was denied. Allow the mic in the browser (needs HTTPS or localhost).'
    case 'no-mic':
      return 'No microphone found.'
    case 'network':
      return 'Speech recognition needs the internet in this version.'
    default:
      return `Speech recognition error: ${err}`
  }
}
