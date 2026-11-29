# AWAAZ SAATHI – India's Voice-First AI Assistant

> **"Your Voice. Your Language. Your Digital Future."**
> **AWAAZ SAATHI – Technology should understand people, not force people to understand technology.**

Awaaz Saathi is a production-quality, multilingual voice-first AI web application built with **Next.js (App Router), TypeScript, Tailwind CSS, Web Audio API, Web Speech API, SQLite (`node:sqlite`), and modular LLM/Speech/Weather/Mandi backends**.

---

## Key Capabilities

1. **10-Step Voice-First AI Engine**
   - Live microphone permission handling & privacy status badge.
   - Real-time frequency waveform via Web Audio API `AnalyserNode`.
   - Browser Web Speech API (`SpeechRecognition`) + extensible server-side Whisper STT (`POST /api/ai/stt`).
   - Automatic script & code-switching language detection (Gujarati, Hindi/Devanagari, Hinglish, Gujlish, Marathi, Tamil, Telugu, Bengali, Kannada, Punjabi, Malayalam, English).
   - Noise & accent handling: low-confidence/garbled audio responds honestly with `"Maaf kijiye, mujhe aapki baat poori tarah samajh nahi aayi. Kya aap dobara bol sakte hain?"` plus transcript review/editing before sending.
   - Browser SpeechSynthesis TTS with Indian voice matching (`gu-IN`, `hi-IN`, `en-IN`, etc.) + extensible ElevenLabs/OpenAI TTS (`POST /api/ai/tts`).
   - Continuous conversation mode (auto-listens after speaking reply).

2. **Four Specialized Saathi Modules**
   - **Farmer Saathi**: Live Open-Meteo 5-day weather & farming tips (no API key needed), cautious crop disease voice assistant, and APMC Mandi prices (`data.gov.in` when configured + clearly labelled demo fallback).
   - **Business Saathi**: Voice-driven sales, expenses & customer orders with mandatory user confirmation before saving, live Net Balance KPIs, CSV export, and printable ledger reports.
   - **Yojana Saathi**: Searchable verified official Indian government schemes (PM-KISAN, Ayushman Bharat PM-JAY, PM Mudra, PMFBY, Atal Pension, PMAY, e-Shram) with direct `.gov.in` links and helpline numbers.
   - **Daily Saathi**: Voice-created reminders & daily tasks, senior-friendly large text mode, and simple everyday explanations.

3. **Hackathon Demonstration Mode**
   - Dedicated 4-scenario interactive walkthrough (Gujarati weather, Hindi shopkeeper sale with confirmation card, Senior Citizen scheme explanation in Gujarati, and Mixed Gujarati+Hindi+English code-switching) clearly labelled `[DEMO SIMULATION]`.

4. **Honesty & Security**
   - API keys remain strictly server-side (`src/lib/ai/*`, `src/app/api/*`).
   - Never pretends mocked data is live AI: if `GEMINI_API_KEY` / `OPENAI_API_KEY` is missing, clearly shows an honest setup notice.
   - Financial transactions and reminders are never saved without explicit user confirmation.

---

## Quick Setup

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```
Edit `.env.local` and add at least one LLM API key for live conversational AI:
- `GEMINI_API_KEY=...` (Google AI Studio – recommended for Indian languages)
- OR `OPENAI_API_KEY=...`
- OR `LLM_BASE_URL=...` + `LLM_API_KEY=...` (Groq / OpenRouter / Ollama)

Optional:
- `DATA_GOV_API_KEY=...` for live Agmarknet Mandi prices from `data.gov.in`.
- `AUTH_SECRET=...` (required in production; local dev uses a safe default).

### 3. Run Locally
```bash
npm run dev
```
Open `http://localhost:3000` in **Google Chrome** or **Microsoft Edge** for full Web Speech Recognition + Web Audio waveform support.

### 4. Run Tests & Production Build
```bash
npm run typecheck
npm test
npm run build
```
