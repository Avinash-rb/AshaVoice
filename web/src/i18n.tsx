import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { I18n } from './types'

export type Lang = 'hi' | 'en'

/** Every UI string, [Hindi, English]. Form content (questions, labels, alerts) comes from the templates. */
const S = {
  'app.name': ['आशा वॉइस', 'ASHA Voice'],
  'app.tagline': ['बोलिए, फ़ॉर्म अपने आप भरेगा', 'Talk, and the form fills itself'],

  'nav.today': ['आज', 'Today'],
  'nav.patients': ['लाभार्थी', 'Patients'],
  'nav.records': ['रिकॉर्ड', 'Records'],
  'nav.analytics': ['विश्लेषण', 'Analytics'],
  'nav.incentives': ['प्रोत्साहन', 'Incentives'],

  loading: ['लोड हो रहा है…', 'Loading…'],
  retry: ['फिर से', 'Retry'],
  save: ['सेव करें', 'Save'],
  cancel: ['रद्द करें', 'Cancel'],
  close: ['बंद करें', 'Close'],
  back: ['वापस', 'Back'],
  edit: ['बदलें', 'Edit'],
  add: ['जोड़ें', 'Add'],
  start: ['शुरू करें', 'Start'],
  continue: ['जारी रखें', 'Continue'],
  report: ['रिपोर्ट', 'Report'],
  print: ['प्रिंट', 'Print'],
  search: ['खोजें', 'Search'],
  all: ['सभी', 'All'],
  yes: ['हाँ', 'Yes'],
  no: ['नहीं', 'No'],
  open: ['खोलें', 'Open'],
  remove: ['हटाएँ', 'Remove'],
  optional: ['वैकल्पिक', 'optional'],
  logout: ['लॉग आउट', 'Log out'],
  reset_demo: ['डेमो डेटा रीसेट', 'Reset demo data'],
  reset_confirm: ['सारा डेमो डेटा शुरू की स्थिति में लौटाएँ?', 'Reset all demo data to the starting state?'],
  reset_done: ['डेमो डेटा रीसेट हो गया', 'Demo data reset'],
  language: ['भाषा', 'Language'],
  saved: ['सेव हो गया', 'Saved'],
  of: ['में से', 'of'],

  'ai.ready': ['AI तैयार (हमारे सर्वर पर)', 'AI ready (on our server)'],
  'ai.loading': ['AI लोड हो रहा है…', 'AI loading…'],
  'ai.downloading': ['AI मॉडल डाउनलोड हो रहा है…', 'AI model downloading…'],
  'ai.offline': ['AI बंद है', 'AI offline'],
  'server.offline': ['सर्वर से संपर्क नहीं', 'Server offline'],

  'login.title': ['लॉग इन करें', 'Log in'],
  'login.subtitle': ['अपना आशा आईडी और पिन डालें', 'Enter your ASHA ID and PIN'],
  'login.id': ['आशा आईडी', 'ASHA ID'],
  'login.pin': ['पिन', 'PIN'],
  'login.submit': ['लॉग इन', 'Log in'],
  'login.demo': ['डेमो लॉगिन', 'Demo logins'],
  'login.demo_hint': ['टैप करके भरें', 'Tap to fill'],
  'login.privacy': ['आपका डेटा हमारे ही सर्वर पर रहता है। कोई बाहरी AI सेवा नहीं।', 'Your data stays on our own server. No outside AI service.'],

  'today.hello': ['नमस्ते, {name} दीदी', 'Hello, {name}'],
  'today.todo': ['आज के भ्रमण', 'Visits to do'],
  'today.overdue': ['देर हो गई', 'Overdue'],
  'today.high_risk': ['उच्च जोखिम', 'High risk'],
  'today.done_month': ['इस महीने पूरे', 'Done this month'],
  'today.in_progress': ['जारी', 'In progress'],
  'today.due': ['आज', 'Due today'],
  'today.upcoming': ['आने वाले 7 दिन', 'Next 7 days'],
  'today.empty': ['आज कोई भ्रमण बाकी नहीं', 'No visits due today'],
  'today.register': ['नया पंजीकरण', 'Register'],
  'today.risk_title': ['ध्यान दें: उच्च जोखिम', 'Needs attention: high risk'],

  'st.done': ['पूरा', 'Done'],
  'st.due': ['आज', 'Due today'],
  'st.overdue': ['देर', 'Overdue'],
  'st.upcoming': ['आने वाला', 'Upcoming'],
  'st.in_progress': ['जारी', 'In progress'],
  'st.pending': ['बाकी', 'Pending'],

  'due.today': ['आज', 'Today'],
  'due.tomorrow': ['कल', 'Tomorrow'],
  'due.overdue': ['{n} दिन देर', '{n} days overdue'],
  'due.in': ['{n} दिन में', 'in {n} days'],
  'done.on': ['{date} को पूरा', 'Done {date}'],
  'age.days': ['{n} दिन का', '{n} days old'],
  'age.months': ['{n} महीने का', '{n} months old'],
  'preg.weeks': ['{n} हफ़्ते की गर्भवती', '{n} weeks pregnant'],
  edd: ['प्रसव की तारीख', 'Due date'],
  mother: ['माँ', 'Mother'],
  'kind.child': ['बच्चा', 'Child'],
  'kind.pregnant': ['गर्भवती', 'Pregnant'],
  'kind.woman': ['माँ / महिला', 'Mother / woman'],

  'patients.title': ['लाभार्थी', 'Patients'],
  'patients.sub': ['आपके क्षेत्र के सभी परिवार और उनके रिकॉर्ड', 'Everyone in your area and their records'],
  'patients.search': ['नाम या परिवार से खोजें', 'Search by name or family'],
  'patients.empty': ['कोई लाभार्थी नहीं मिला', 'No one found'],
  'patients.visits': ['{done}/{total} भ्रमण', '{done}/{total} visits'],
  'patients.last': ['पिछला', 'Last'],
  'patients.next': ['अगला', 'Next'],
  'patients.none_next': ['कोई भ्रमण तय नहीं', 'No visit scheduled'],
  'risk.high': ['उच्च जोखिम', 'High risk'],
  'risk.watch': ['ध्यान दें', 'Watch'],
  'risk.normal': ['सामान्य', 'Normal'],

  'profile.alerts': ['अभी की चिंताएँ', 'Current concerns'],
  'profile.no_alerts': ['पिछले भ्रमण में कोई खतरे का लक्षण नहीं', 'No danger signs at the last visit'],
  'profile.emergency': ['आपातकालीन कार्ड', 'Emergency card'],
  'profile.blood_group': ['ब्लड ग्रुप', 'Blood group'],
  'profile.add_note': ['नई जानकारी जोड़ें', 'Add a detail'],
  'profile.no_notes': ['अभी कोई जानकारी नहीं', 'Nothing recorded yet'],
  'profile.trends': ['समय के साथ', 'Over time'],
  'profile.no_trends': ['रुझान दिखाने के लिए कम से कम 2 भ्रमण चाहिए', 'Trends appear after 2 or more visits'],
  'profile.timeline': ['सभी भ्रमण', 'All visits'],
  'profile.children': ['बच्चे', 'Children'],
  'profile.household': ['परिवार', 'Household'],
  'profile.phone': ['फ़ोन', 'Phone'],
  'profile.show': ['जवाब देखें', 'Show answers'],
  'profile.hide': ['छिपाएँ', 'Hide'],
  'profile.edit': ['विवरण बदलें', 'Edit details'],
  'profile.reschedule': ['तारीख बदलने पर बाकी भ्रमण फिर से तय होंगे', 'Changing the date reschedules pending visits'],
  'profile.not_recorded': ['दर्ज नहीं', 'Not recorded'],

  'reg.title': ['नया पंजीकरण', 'Register a person'],
  'reg.household': ['परिवार', 'Household'],
  'reg.existing': ['मौजूदा परिवार', 'Existing household'],
  'reg.new': ['नया परिवार', 'New household'],
  'reg.choose': ['परिवार चुनें', 'Choose a household'],
  'reg.head': ['परिवार के मुखिया का नाम', 'Head of household'],
  'reg.village': ['गाँव', 'Village'],
  'reg.phone': ['फ़ोन नंबर', 'Phone number'],
  'reg.who': ['किसका पंजीकरण?', 'Who are you registering?'],
  'reg.name': ['नाम', 'Name'],
  'reg.lmp': ['आखिरी माहवारी की तारीख (LMP)', 'Last period date (LMP)'],
  'reg.dob': ['जन्म की तारीख', 'Date of birth'],
  'reg.mother': ['माँ', 'Mother'],
  'reg.no_mother': ['माँ इस परिवार में नहीं', 'Mother not in this household'],
  'reg.submit': ['पंजीकरण करें', 'Register'],
  'reg.done': ['पंजीकरण हुआ। {n} भ्रमण तय हुए।', 'Registered. {n} visits scheduled.'],
  'reg.edd_hint': ['प्रसव की अनुमानित तारीख: {date}', 'Expected delivery: {date}'],

  'records.title': ['सभी रिकॉर्ड', 'All records'],
  'records.sub': ['पूरे हुए सभी भ्रमण, खोज और फ़िल्टर के साथ', 'Every completed visit, searchable'],
  'records.form_all': ['सभी फ़ॉर्म', 'All forms'],
  'records.alerts_only': ['सिर्फ खतरे वाले', 'With danger signs only'],
  'records.date': ['तारीख', 'Date'],
  'records.patient': ['लाभार्थी', 'Patient'],
  'records.form': ['फ़ॉर्म', 'Form'],
  'records.alerts': ['चेतावनी', 'Alerts'],
  'records.captured': ['कैसे भरा', 'Captured by'],
  'records.empty': ['कोई रिकॉर्ड नहीं मिला', 'No records found'],
  'records.count': ['{n} रिकॉर्ड', '{n} records'],
  'records.prev': ['पिछला', 'Previous'],
  'records.next': ['अगला', 'Next'],

  'an.title': ['विश्लेषण', 'Analytics'],
  'an.sub': ['आपके काम और आपके क्षेत्र की सेहत, एक नज़र में', 'Your work and your area’s health at a glance'],
  'an.demo_note': ['इसमें डेमो के लिए बनाया गया पुराना रिकॉर्ड भी शामिल है।', 'Includes made-up history created for the demo.'],
  'an.done_month': ['इस महीने पूरे भ्रमण', 'Visits completed this month'],
  'an.on_time': ['समय पर पूरे (90 दिन)', 'On time (last 90 days)'],
  'an.overdue': ['देर वाले भ्रमण', 'Overdue visits'],
  'an.high_risk': ['उच्च जोखिम वाले लोग', 'People at high risk'],
  'an.earned': ['इस महीने का प्रोत्साहन', 'Incentive this month'],
  'an.people': ['कुल लाभार्थी', 'People looked after'],
  'an.per_week': ['हर हफ़्ते पूरे भ्रमण', 'Visits completed per week'],
  'an.per_week_sub': ['पिछले 8 हफ़्ते', 'Last 8 weeks'],
  'an.coverage': ['कार्यक्रम कवरेज', 'Programme coverage'],
  'an.coverage_sub': ['आज तक तय भ्रमणों में से पूरे', 'Visits done out of those due so far'],
  'an.danger': ['मिले खतरे के लक्षण', 'Danger signs found'],
  'an.danger_sub': ['पिछले 90 दिन, गिनती', 'Last 90 days, count'],
  'an.danger_empty': ['पिछले 90 दिन में कोई खतरे का लक्षण नहीं', 'No danger signs in the last 90 days'],
  'an.sources': ['जवाब कैसे दर्ज हुए', 'How answers were captured'],
  'an.sources_sub': ['ऐप में दर्ज भ्रमणों के सभी जवाब', 'All answers in visits recorded in the app'],
  'an.sources_empty': ['ऐप में कोई भ्रमण पूरा होने पर यह दिखेगा', 'Appears after a visit is completed in the app'],
  'an.incentives': ['महीने के हिसाब से प्रोत्साहन', 'Incentive earned by month'],
  'an.incentives_sub': ['पिछले 6 महीने (रुपये, अनुमानित दरें)', 'Last 6 months (rupees, placeholder rates)'],
  'an.risk_list': ['उच्च जोखिम वाले लाभार्थी', 'High-risk patients'],
  'an.activity': ['हाल की गतिविधि', 'Recent activity'],
  'an.table': ['तालिका', 'Table'],
  'an.chart': ['चार्ट', 'Chart'],
  'an.week_of': ['{date} वाला हफ़्ता', 'Week of {date}'],
  'an.visits': ['भ्रमण', 'visits'],
  'an.total': ['कुल', 'Total'],
  'src.parser': ['नियम', 'Rules'],
  'src.ai': ['AI', 'AI'],
  'src.manual': ['टैप / टाइप', 'Typed / tapped'],
  'src.seed': ['पुराना', 'Earlier'],

  'claims.title': ['प्रोत्साहन दावा', 'Incentive claim'],
  'claims.sub': ['पूरे हुए काम से अपने आप बना दावा', 'Built automatically from completed work'],
  'claims.month': ['महीना', 'Month'],
  'claims.earned': ['इस महीने मिलेगा', 'Earned this month'],
  'claims.pending': ['काम पूरा होने पर मिलेगा', 'Due once work is complete'],
  'claims.visits': ['इस महीने पूरे भ्रमण', 'Visits completed this month'],
  'claims.lines': ['दावे की मदें', 'Claim items'],
  'claims.completed': ['इस महीने के पूरे भ्रमण', 'Visits completed this month'],
  'claims.each': ['हर भ्रमण पर', 'Paid per visit'],
  'claims.all': ['सभी {n} भ्रमण पूरे होने पर', 'Paid when all {n} visits are done'],
  'claims.earned_chip': ['मिलेगा', 'Earned'],
  'claims.pending_chip': ['बाकी', 'In progress'],
  'claims.none': ['इस महीने कोई काम नहीं', 'No completed work this month'],
  'claims.counts': ['गिना गया', 'Counted toward'],

  'vs.done': ['यह भ्रमण पूरा हो चुका है।', 'This visit is already completed.'],
  'vs.started': ['यह भ्रमण पहले शुरू हुआ था।', 'This visit was started earlier.'],
  'vs.ask_title': ['सवाल पूछें', 'Ask me questions'],
  'vs.ask_desc': ['ऐप हर सवाल बोलकर पूछेगा और जवाब सुनेगा। समझ न आए तो फिर से पूछेगा।', 'The app asks each question aloud and listens. If it doesn’t understand, it asks again.'],
  'vs.ask_btn': ['सवाल शुरू करें', 'Start questions'],
  'vs.listen_title': ['बातचीत सुनें', 'Listen to our conversation'],
  'vs.listen_desc': ['परिवार से सामान्य बात करें, फ़ॉर्म अपने आप भरेगा। परिवार की सहमति ज़रूरी।', 'Talk normally with the family and the form fills itself. Needs the family’s consent.'],
  'vs.consent_q': ['परिवार से पूछें: “क्या हम फ़ॉर्म भरने के लिए आपकी बातचीत सुन सकते हैं?”', 'Ask the family: “May we listen to our conversation to fill the form?”'],
  'vs.record_consent': ['जवाब रिकॉर्ड करें', 'Record their answer'],
  'vs.listening': ['सुन रहा है…', 'Listening…'],
  'vs.agreed': ['परिवार ने हाँ कहा', 'The family agreed'],
  'vs.listen_btn': ['सुनना शुरू करें', 'Start listening'],
  'vs.no_yes': ['साफ़ “हाँ” नहीं सुनाई दिया। फिर से पूछें, या सहमति हो तो बॉक्स टिक करें।', 'No clear “yes” heard. Ask again, or tick the box if they agreed.'],
  'vs.nothing': ['कुछ सुनाई नहीं दिया', 'Nothing heard'],

  'g.asking': ['सवाल पूछ रहा है…', 'Asking…'],
  'g.listening': ['सुन रहा है… बोलिए', 'Listening… speak now'],
  'g.thinking': ['समझ रहा है…', 'Understanding…'],
  'g.retrying': ['फिर से पूछ रहा है…', 'Asking again…'],
  'g.manual': ['कृपया नीचे टैप करके जवाब दें', 'Please tap the answer below'],
  'g.answered': ['{a}/{b} उत्तर', '{a}/{b} answered'],
  'g.start': ['सवाल शुरू करें', 'Start questions'],
  'g.resume': ['जारी रखें', 'Resume'],
  'g.pause': ['रोकें', 'Pause'],
  'g.repeat': ['दोबारा पूछें', 'Ask again'],
  'g.skip': ['छोड़ें', 'Skip'],
  'g.or_tap': ['या टैप / टाइप करें', 'Or tap / type the answer'],
  'g.review_now': ['अभी जाँचें', 'Review now'],
  'g.all_done': ['सब सवाल पूरे', 'All questions done'],
  'g.ask_skipped': ['छोड़े गए {n} सवाल पूछें', 'Ask the {n} skipped'],
  'g.review_submit': ['जाँचें और जमा करें', 'Review & submit'],
  'g.readback': ['जवाब बोलकर सुनाएँ', 'Read answers back'],
  'g.voice_cmds': ['बोलें “दोबारा” = फिर से पूछें, “छोड़ो” = अगला सवाल', 'Say “dobara” to repeat, “chhodo” to skip'],
  'g.ai_wait': ['AI अभी तैयार नहीं है। नीचे टैप करके जवाब दें।', 'AI is not ready yet. Tap the answer below.'],
  'g.recorded': ['दर्ज किया', 'Recorded'],
  'g.opening': ['माइक खुल रहा है…', 'Opening the mic…'],
  'g.previous': ['पिछला सवाल', 'Previous'],
  'g.followup': ['पिछले जवाब पर आधारित', 'Follow-up question'],
  'g.current_answer': ['अभी का जवाब', 'Current answer'],
  'g.mic_tip': ['“टिंग” की आवाज़ के बाद बोलें। फ़ोन/लैपटॉप के पास, सामान्य आवाज़ में।', 'Speak after the chime, close to the device, in a normal voice.'],
  'mic.speak': ['अब बोलिए', 'Speak now'],
  'fu.because': ['{label} भ्रमण में रेफर किया गया था:', 'Referred at the {label} visit for:'],
  'done.followup': ['रेफरल फॉलो-अप भ्रमण {date} के लिए अपने आप तय हो गया।', 'A referral follow-up visit was scheduled for {date}.'],
  'done.speak': ['परिवार को सलाह सुनाएँ', 'Read advice to the family'],
  'done.stop': ['रोकें', 'Stop'],
  'done.whatsapp': ['WhatsApp पर रेफरल भेजें', 'Send referral on WhatsApp'],
  'patients.voice': ['बोलकर नाम खोजें', 'Search by voice'],

  'l.consent': ['परिवार की सहमति ली गई', 'Family consent recorded'],
  'l.start': ['सुनना शुरू करें', 'Start listening'],
  'l.pause': ['रोकें', 'Pause'],
  'l.sample': ['नमूना बातचीत चलाएँ', 'Play sample conversation'],
  'l.stop_sample': ['नमूना रोकें', 'Stop sample'],
  'l.mic_off': ['माइक बंद', 'Mic off'],
  'l.sample_on': ['नमूना चल रहा है', 'Sample playing'],
  'l.ai_filling': ['AI फ़ॉर्म भर रहा है…', 'AI is filling the form…'],
  'l.placeholder': ['बातचीत यहाँ दिखेगी', 'The conversation will appear here'],
  'l.type': ['या लिखें कि क्या कहा गया', 'Or type what was said'],
  'l.other': ['अन्य ज़रूरी जानकारी', 'Other details heard'],
  'l.end': ['बातचीत खत्म', 'End conversation'],
  'l.finishing': ['आखिरी हिस्सा भेज रहा है…', 'Finishing…'],
  'l.ai_busy': ['AI व्यस्त था, इस हिस्से को सिर्फ नियमों ने भरा। बाकी अंत में पूछा जाएगा।', 'AI was busy, so only the rules filled this part. Anything missing will be asked at the end.'],
  'l.ai_loading': ['AI अभी लोड हो रहा है। आपकी बात सुरक्षित है, थोड़ी देर में फिर भेजेंगे।', 'AI is still loading. Your words are kept and will be sent again shortly.'],
  'l.ended': ['बातचीत पूरी', 'Conversation ended'],
  'l.filled': ['{total} में से {n} भरे गए', '{n} of {total} fields filled'],
  'l.left': ['{n} सवाल बाकी:', '{n} questions left:'],
  'l.ask_now': ['अभी पूछें', 'Ask them now'],
  'l.skip_review': ['सीधे जाँच पर जाएँ', 'Skip to review'],
  'l.continue': ['फिर से सुनें', 'Continue listening'],

  'r.title': ['जाँचें और पुष्टि करें', 'Check and confirm'],
  'r.help': ['हर जवाब के नीचे वही शब्द हैं जिनसे वह भरा गया। गलत हो तो टैप करके बदलें।', 'Each answer shows the words it came from. Tap to correct anything.'],
  'r.missing': ['{n} दर्ज नहीं:', '{n} not recorded:'],
  'r.ask_now': ['अभी पूछें', 'Ask now'],
  'r.other': ['अन्य जानकारी (आपातकालीन कार्ड में जाएगी)', 'Other details (saved to the emergency card)'],
  'r.note_ph': ['जैसे: ब्लड ग्रुप B+', 'e.g. blood group B+'],
  'r.submit': ['पुष्टि करें और जमा करें', 'Confirm & submit'],
  'r.check': ['AI और नियम अलग पढ़ रहे हैं, कृपया जाँचें', 'AI and rules read this differently, please check'],
  'r.done': ['भ्रमण पूरा और सेव हो गया', 'Visit completed and saved'],
  'r.claim_note': ['प्रोत्साहन दावे में जुड़ गया', 'Added to your incentive claim'],

  'fb.form': ['फ़ॉर्म', 'Form'],
  'fb.check': ['जाँचें', 'check'],
  'al.refer': ['रेफर करें', 'Refer'],
  'al.watch': ['ध्यान दें', 'Watch'],
  'al.advise': ['सलाह', 'Advise'],
  'al.ambulance': ['108 एम्बुलेंस', '108 Ambulance'],
  'mic.hearing': ['आवाज़ आ रही है', 'Hearing you'],
  'rep.title': ['भ्रमण रिपोर्ट', 'Visit report'],

  'act.login': ['लॉग इन किया', 'Logged in'],
  'act.visit_started': ['भ्रमण शुरू किया', 'Started a visit'],
  'act.visit_completed': ['भ्रमण पूरा किया', 'Completed a visit'],
  'act.person_registered': ['नया पंजीकरण', 'Registered a person'],
  'act.household_created': ['नया परिवार जोड़ा', 'Added a household'],
  'act.person_updated': ['विवरण बदला', 'Updated details'],
  'act.emergency_card_updated': ['आपातकालीन कार्ड बदला', 'Updated an emergency card'],
  'act.demo_reset': ['डेमो रीसेट', 'Reset demo data'],
} as const

export type Key = keyof typeof S

interface Ctx {
  lang: Lang
  setLang: (l: Lang) => void
  t: (key: Key, vars?: Record<string, string | number>) => string
  L: (i: I18n | undefined) => string
}

const I18nCtx = createContext<Ctx | null>(null)

function initialLang(): Lang {
  const saved = localStorage.getItem('asha.lang')
  if (saved === 'hi' || saved === 'en') return saved
  return navigator.language?.toLowerCase().startsWith('hi') ? 'hi' : 'en'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(initialLang)

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const setLang = useCallback((l: Lang) => {
    localStorage.setItem('asha.lang', l)
    setLangState(l)
  }, [])

  const value = useMemo<Ctx>(() => {
    const idx = lang === 'hi' ? 0 : 1
    return {
      lang,
      setLang,
      t: (key, vars) => {
        let s: string = S[key]?.[idx] ?? key
        if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, String(v))
        return s
      },
      L: (i) => (i ? (i[lang] ?? i.en ?? i.hi ?? '') : ''),
    }
  }, [lang, setLang])

  return <I18nCtx.Provider value={value}>{children}</I18nCtx.Provider>
}

export function useT(): Ctx {
  const c = useContext(I18nCtx)
  if (!c) throw new Error('useT outside I18nProvider')
  return c
}
