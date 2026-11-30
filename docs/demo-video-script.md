# ASHA Voice: demo video script (3:00)

**Limit:** the Round 2 brief allows **up to 3 minutes**. This script is timed to **2:55**, which leaves
5 seconds spare. If a take runs long, cut the scenes marked *(optional)* rather than going over.

**The flow:** a 36-second introduction (who we are, the problem, what we built and how), then one visit,
start to finish. Uma's 14-day-old baby is not feeding well. The ASHA visits, talks with Uma, and the
form fills itself. The app catches three danger signs, asks only what nobody mentioned, remembers last
week's jaundice, sends a referral, and schedules tomorrow's check-up. One core flow, end to end, by voice.

**Cast:** three of you, one role each. Decide who takes which.
- **Narrator** (English): the voice-over in every scene.
- **ASHA** (Hindi): the ASHA's lines in Scene 6.
- **Uma** (Hindi): the mother. Off-screen voice is fine.
- In Scene 1, each of you says your own name.
- Only two of you? The narrator also speaks the ASHA's lines. Only one? Use **Plan B** in Scene 6 (the
  sample conversation) and voice Uma's short answers yourself.

Replace **[your name]** and **[your-repo]** everywhere below before you record.

---

## Before you record (15 minutes)

1. Make **four cards** at 1920×1080 (Google Slides or PowerPoint, exported as images): **title**,
   **problem**, **how it's built** and **end**. Their text is in Scenes 1, 2, 3 and 13. Use large text on
   a plain background. Slides from the pitch deck can double as these cards.
2. `docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d`, wait until the header pill says
   **AI ready**.
3. Do one throw-away listen-mode visit, so the model is warm (the first AI call is the slowest).
4. **Reset demo data** (sidebar → your name → Reset demo data). Do this before **every** take.
5. Chrome only. Close other tabs, hide the bookmarks bar (Ctrl+Shift+B), zoom 110% (Ctrl +).
6. Microphone: Windows Settings → Sound → Input → your mic, volume 80–100%. In Chrome, the mic icon in the
   address bar → "Always allow" for localhost.
7. Language: **EN** in the header (judges read English); the app still *speaks* Hindi.
8. Guided-mode **Read answers back** is ticked (it is by default).
9. Recorder: OBS Studio (free). 1920×1080, 30 fps. Capture the Chrome window, **desktop audio**
   (so the app's Hindi voice is recorded) and **mic** (your narration and Uma).
   Windows' Game Bar (Win+Alt+R) also works but records only one window.
10. Say the Hindi lines once out loud as a rehearsal. Speak at normal volume, 20–30 cm from the mic,
    and wait for the chime before answering in guided mode.

---

## The script

### Part 1 · Introduction (0:00–0:36)

### Scene 1 · 0:00–0:06 · Who we are
**On screen:** the title card.
> **ASHA Voice**
> Talk, and the visit form fills itself
> Healthcare theme · Scaler × Wispr "India Runs on Voice"
> [your name] · Siddesh · Pranav · VIT Pune

**Say** (each person says their own line):
> **You:** "Hi, I'm [your name]." **Siddesh:** "I'm Siddesh." **Pranav:** "And I'm Pranav. We're from VIT Pune."

Recording the voice-over alone? "Hi, we're [your name], Siddesh and Pranav, from VIT Pune."

### Scene 2 · 0:06–0:22 · The problem
**On screen:** the problem card.
> **Healthcare: the problem**
> - About **10 lakh ASHA workers**: the village health workers who visit every pregnant woman and newborn
> - Every visit goes into **paper registers**, then is copied again for monthly reports and claims
> - It's slow and error-prone, danger signs can be missed, and **her incentive pay depends on this paperwork**

**Say:**
> "Our theme is healthcare. India's ten lakh ASHA workers visit every pregnant woman and newborn in
> their village. They write each visit on paper, then copy it again for reports. It's slow, danger
> signs get missed, and her pay depends on it."

### Scene 3 · 0:22–0:36 · What we built, and how
**On screen:** the how-it's-built card. The top line is the flow, then the stack.

**She talks → speech to text (Hindi) → rules + local AI fill the form → danger signs, report, referral, incentive**

| | |
|---|---|
| Voice | Chrome's built-in speech recognition and Hindi text-to-speech (Web Speech API) |
| Frontend | React + TypeScript (Vite), served by nginx |
| Backend | FastAPI (Python) + PostgreSQL |
| AI | Qwen 2.5 (3B), an open model on our own server, run with Ollama |
| Safety | Official forms as JSON templates; danger signs from fixed medical rules |
| Run | `docker compose up`: one command, no API keys |

**Say:**
> "So we built ASHA Voice: she talks with the family in Hindi, and the official form fills itself.
> It's React, FastAPI and Postgres, with an open Qwen model running on our own server through Ollama.
> No API keys."

**Don't call it "fully offline".** Chrome's speech recognition sends the audio to Google's speech
service. "No API keys" and "the AI runs on our own server" are both true. If a judge asks, say that
plainly; a later version could run an open speech model on the server too.

### Part 2 · The demo (0:36–2:55)

### Scene 4 · 0:36–0:44 · Today
**Do:** tap the **Sunanda Jadhav** demo login. The **Today** screen opens. Move the cursor over the tiles,
then the red **Needs attention** box.
**Say:**
> "Here's Sunanda, our demo ASHA. Today's visits are ready, and Uma's baby is already flagged:
> jaundice at last week's visit."

### Scene 5 · 0:44–0:53 · Start the visit, with consent
**Do:** on **Baby of Uma · Day 14**, click **Start** → in **Listen to our conversation**, click
**Record their answer**.
**Uma (Hindi):** "हाँ, ठीक है।" *(haan, theek hai: "yes, okay")*
**Do:** the box **The family agreed** ticks itself → click **Start listening**.
**Say (after the tick):**
> "Nothing is recorded without the family's spoken consent."

### Scene 6 · 0:53–1:27 · The conversation fills the form
**Plan A (live):** click **Start listening** (the mic turns red), then the ASHA and Uma have the
conversation below at a normal pace. **Plan B (safe):** click **Play sample conversation**; it plays the
same lines. Either way, keep the right-hand form in view. It fills in live, each answer with the exact
words it came from, and red alerts appear at the top.

आशा: नमस्ते उमा जी, आज बच्चे का चौदहवाँ दिन है। बच्चा कैसा है?

उमा: नमस्ते दीदी। कल से बच्चा ठीक से दूध नहीं पी रहा, बहुत कम चूसता है।

आशा: चलो वज़न करते हैं। वज़न 2.4 किलो आया है।

आशा: तापमान देखती हूँ। 99 डिग्री... नहीं नहीं, 100.4 डिग्री है।

आशा: मैंने एक मिनट साँस गिनी, 64 बार हुई।

उमा: नाल तो सूख गई है, कोई मवाद नहीं है।

आशा: आँखें या त्वचा पीली तो नहीं लग रही? उमा: नहीं दीदी, पीली नहीं है।

उमा: रोता है, हाथ-पैर भी हिलाता है। झटके कभी नहीं आए।

उमा: सिर्फ अपना दूध देती हूँ, पानी या घुट्टी नहीं देती। कपड़े में लपेटकर रखती हूँ।

आशा: आपको बुखार या ज़्यादा खून तो नहीं आ रहा? उमा: नहीं दीदी, मैं ठीक हूँ।

उमा: वैसे मेरा ब्लड ग्रुप B पॉज़िटिव है। और रात को गाँव में गाड़ी नहीं मिलती।

**Narrator (over the filling form, between lines or after):**
> "She just talks normally, and the form fills itself: weight, temperature even after a
> self-correction, breathing. Every answer shows the exact words it came from. And three danger signs
> light up red: not feeding, fever, fast breathing."

**Edit note:** if the AI takes a few seconds between lines, cut the wait or speed it up 2× and add a small
"sped up" caption.

### Scene 7 · 1:27–1:32 · Only what's missing
**Do:** click **End conversation**. The panel says how many questions are left → click **Ask them now** →
click **Resume**.
**Say:**
> "When they finish, it asks only what nobody mentioned."

### Scene 8 · 1:32–2:02 · The voice agent asks (live voice)
**Do:** let the app speak each question. **Wait for the chime and "Speak now"**, then answer.
It reads each answer back and moves on.

| App asks (Hindi) | Uma answers | What to point at |
|---|---|---|
| दिन में कितनी बार दूध पिलाती हैं? | "छह बार" *(chhe baar)* | A new **Watch** alert: fewer than 8 feeds |
| बच्चे को बुखार कितने दिन से है? | "कल से" *(kal se)* | Read back as **1 day**. This question only exists because of the fever. |
| साँस लेते समय क्या बच्चे की छाती अंदर धँसती है? | "नहीं" *(nahin)* | A one-word answer, caught |
| पिछली बार बच्चे की आँखें पीली थीं। क्या अब पीलापन कम हो गया है? | "हाँ, कम हो गया" *(haan, kam ho gaya)* | The **Follow-up question** chip |

**Say (over the 4th question):**
> "Questions adapt. This one is asked only because last week's visit found jaundice. The app remembers."

**(optional, +8 s, only if your take is running short)** Show recovery: when a question is asked, say
"उम्म…" instead of answering. The app replies "माफ़ कीजिए, समझ नहीं आया, कृपया हाँ या नहीं में बताइए"
and listens again. Or click **Previous** to go back one question.

**Do:** click **Review now →** (the last two questions can stay empty for the demo).

### Scene 9 · 2:02–2:15 · Check and confirm
**Do:** scroll the **Check and confirm** list slowly. Hover one quote and its **Rules** / **AI** badge.
Click **Confirm & submit**.
**Say:**
> "The ASHA stays in charge: every value shows its source, she can fix anything with a tap, and
> danger signs come from fixed medical rules, never from the AI."

### Scene 10 · 2:15–2:28 · After the visit
**Do:** on the completed screen, point at **A referral follow-up visit was scheduled for tomorrow**.
Click **Read advice to the family** for 2–3 seconds (the app speaks Hindi) → click **Stop**.
Click **Send referral on WhatsApp**. If WhatsApp Desktop or WhatsApp Web is logged in on this laptop,
pick any test contact (or "Message yourself") so the ready Hindi message shows for 2 seconds, then close it
without sending. If WhatsApp isn't set up on the laptop, just hover the button and skip the click.
**Say:**
> "It reads the advice aloud to the family, sends a ready referral on WhatsApp, and books tomorrow's
> follow-up automatically."

### Scene 11 · 2:28–2:40 · It's a system, not a form
**Do:** click **Today** → point at the new **Referral follow-up** card ("Referred at the Day 14 visit
for: Not feeding well…"). Click **Baby of Uma** → show the weight trend chart and the visit history.
**Say:**
> "Tomorrow's check is already on her list, with the reason. Every patient has a full history and trends."

### Scene 12 · 2:40–2:48 · Pay, and Hindi *(optional)*
**Do:** click **Incentives** → point at Uma's newborn-care line **3/6**. Then click **हिं** in the header to
show the whole app in Hindi. (Analytics only if you have spare seconds.)
**Say:**
> "Her incentive claim updates itself, and the whole app works in Hindi."

### Scene 13 · 2:48–2:55 · Close
**On screen:** the end card.
> **ASHA Voice** · Talk, and the form fills itself
> [your name] · Siddesh · Pranav · VIT Pune
> Open source · no API keys · AI on our own server
> github.com/[your-repo]

**Say:**
> "ASHA Voice. Ten lakh ASHAs: let them talk, and we'll do the paperwork. Thank you!"

---

## If something goes wrong during a take

| Problem | Do this |
|---|---|
| The app didn't hear an answer | It listens again by itself. If it still fails, tap the answer in "Or tap / type the answer". It's a feature, so keep rolling. |
| Live conversation (Plan A) mishears | Keep going: the quotes show what it heard. Or redo the take with **Plan B**. |
| AI is slow | Cut or speed up the waiting in editing. |
| You recorded a visit by mistake | Sidebar → your name → **Reset demo data**, start the take again. |
| Over 2:55 | Cut in this order: Scene 8's optional part, Analytics in Scene 12, the profile in Scene 11, then all of Scene 12. Keep the introduction. |

## Editing
- Scenes 1–3 and 13 are cards with voice-over. Record the voice-over separately (a quiet room, phone
  voice memo is fine) and lay it over the card images; record the app scenes in one OBS take.
- Leave the how-it's-built card on screen for its full 14 seconds; people pause on it.
- Add English subtitles for every Hindi line (YouTube's auto-captions won't translate them well).
  Burn them in, or upload an `.srt` file.
- Zoom in (crop 120–150%) on the right-hand form in Scene 6 and on the follow-up chip in Scene 8.
- Keep the app's own Hindi voice audible; lower any background music under it.
- No music is needed. If you add any, keep it quiet and royalty-free.

## YouTube upload
- **Visibility:** Unlisted (allowed) or Public.
- **Title:** ASHA Voice — a voice-first visit assistant for ASHA workers (Hindi) | India Runs on Voice
- **Description:**
  ```
  ASHA workers record every home visit on paper. With ASHA Voice, she just talks with the family in
  Hindi and the official visit form fills itself, with danger signs flagged, the report printed,
  a referral follow-up scheduled and her incentive claim updated.

  • Listens to the conversation (with consent) or asks the questions aloud
  • Adaptive questions: follow-ups depend on answers and on the previous visit
  • Every value shows the exact words it came from; the ASHA confirms everything
  • Danger signs come from fixed medical rules, not AI judgement
  • Open source, runs without any API keys: the AI model runs on our own server

  Built with: React + TypeScript, FastAPI, PostgreSQL, Qwen 2.5 on Ollama, Docker Compose

  Team: [your name], Siddesh and Pranav · VIT Pune
  Code: https://github.com/[your-repo]
  Theme: Healthcare · Scaler × Wispr "India Runs on Voice"
  ```
- **Chapters** (paste in the description). YouTube needs every chapter to be at least 10 seconds,
  so short scenes share a chapter:
  ```
  0:00 Who we are and the problem
  0:22 What we built and the tech stack
  0:36 Today's visits and consent
  0:53 The conversation fills the form
  1:32 Voice questions that adapt
  2:02 Check and confirm
  2:15 Referral, advice and follow-up
  2:28 History, incentive, Hindi
  ```
