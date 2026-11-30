// What the app SAYS in guided mode (always Hindi, since the family hears it), and voice commands.
import type { Field } from '../types'

const UNIT_WORDS: Record<string, string> = {
  kg: 'किलो', '°F': 'डिग्री', '/min': 'बार प्रति मिनट', 'times/day': 'बार', 'g/dL': 'ग्राम', mmHg: '',
}

export function spokenValue(f: Field, v: unknown): string {
  switch (f.type) {
    case 'yesno':
      return v ? 'हाँ' : 'नहीं'
    case 'choice':
      return f.options?.find((o) => o.key === v)?.label.hi ?? String(v)
    case 'bp': {
      const b = v as { sys: number; dia: number }
      return `${b.sys} बाय ${b.dia}`
    }
    case 'number':
      return `${v} ${f.unit ? (UNIT_WORDS[f.unit] ?? f.unit) : ''}`.trim()
    default:
      return String(v)
  }
}

/** Short confirmation after an answer is recorded: "ठीक है। बच्चे का वज़न: 2.4 किलो।" */
export const readBack = (f: Field, v: unknown) => `ठीक है। ${f.label.hi ?? ''}: ${spokenValue(f, v)}।`

/** How to answer, by question type: said again when the answer was not understood. */
export function answerHint(f: Field): string {
  switch (f.type) {
    case 'yesno':
      return 'कृपया हाँ या नहीं में बताइए।'
    case 'number':
      return f.unit === 'kg' ? 'कृपया वज़न किलो में बताइए, जैसे ढाई किलो।' : 'कृपया सिर्फ संख्या बताइए।'
    case 'bp':
      return 'बीपी ऐसे बताइए: एक सौ बीस बाय अस्सी।'
    case 'choice':
      return `इनमें से बताइए: ${(f.options ?? []).map((o) => o.label.hi).join(', या ')}।`
    default:
      return 'कृपया फिर से बताइए।'
  }
}

export const promptNoHear = (f: Field) => `माफ़ कीजिए, आवाज़ नहीं आई। ${f.q.hi ?? ''}`
export const promptUnclear = (f: Field) => `माफ़ कीजिए, समझ नहीं आया। ${answerHint(f)}`
export const promptGiveUp = 'कोई बात नहीं। कृपया स्क्रीन पर टैप करके जवाब भर दीजिए।'
export const promptAllDone = 'सब सवाल पूरे हो गए। धन्यवाद।'

const norm = (s: string) => s.toLowerCase().replace(/[।.,!?]/g, ' ').replace(/\s+/g, ' ').trim()
const REPEAT = ['दोबारा', 'दुबारा', 'फिर से', 'फिर से पूछो', 'फिर से बोलो', 'repeat', 'again', 'dobara', 'phir se']
const SKIP = ['छोड़ो', 'छोड़ दो', 'छोड़िए', 'अगला', 'अगला सवाल', 'आगे', 'skip', 'next', 'chhodo', 'agla']

const BACK = ['पीछे', 'पिछला', 'पिछला सवाल', 'पीछे जाओ', 'वापस', 'back', 'previous', 'pichla', 'peeche']

/** "दोबारा" / "छोड़ो" / "पिछला" said on its own (not inside a longer answer). */
export function voiceCommand(text: string): 'repeat' | 'skip' | 'back' | null {
  const t = norm(text)
  if (!t || t.split(' ').length > 3) return null
  if (REPEAT.some((w) => t === w || t.startsWith(`${w} `))) return 'repeat'
  if (SKIP.some((w) => t === w || t.startsWith(`${w} `))) return 'skip'
  if (BACK.some((w) => t === w || t.startsWith(`${w} `))) return 'back'
  return null
}

/** Said when going back to an earlier question that already has an answer. */
export const promptPrevious = (f: Field, v: unknown) =>
  `पिछला सवाल। अभी का जवाब ${spokenValue(f, v)} है। ${f.q.hi ?? ''}`

/** The family's advice, read aloud at the end of the visit. */
export const adviceIntro = 'परिवार के लिए सलाह।'
