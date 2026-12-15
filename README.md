# SwaraBattle — Multilingual Tongue-Twister Arena

**Built for IIT Bombay Techfest** · Inspired by **Swaram / Swaraha** phonetics and **Indus (Sarvam AI)**.

SwaraBattle turns Indian vowel phonetics (*Swaram / Swaraha* — short vs. long vowels, retroflex vs. dental consonants, *Mahaprana* aspiration, *Anusvara*, and *Visarga*) and classic Indic tongue twisters into a competitive **1v1 & Solo Voice Battle** across **9 languages**: Sanskrit, Hindi, Marathi, Tamil, Bengali, Telugu, Gujarati, Kannada, and Hinglish.

---

## Key Features

- **1v1 Battle Arena (3 Rounds):** Two players compete head-to-head on the exact same multilingual tongue twister with a 3-2-1 prep countdown, live timer, syllable-per-second (SPS) pace meter, waveform visualizer, and shareable match scorecards.
- **4-Axis Shiksha Pronunciation Diagnostics:** Scores **Word Accuracy**, **Swara Matra (Vowel Length)**, **Mahaprana (Aspiration Control)**, **Murdhanya / Sthana (Retroflex Clarity)**, and **Laya (Pace in Syllables/sec)** with targeted coaching on your weakest sound.
- **Tap-to-Hear Word Stage & Phonetic Highlighting:** Tap any word in a tongue twister (or any missed word in results) to hear it at `0.75x` slow speed, with optional color-coding for *Dirgha* vowels, *Mahaprana* consonants, and *Murdhanya* retroflexes.
- **Swaram & Swaraha Lab:** Interactive phonetic trainer covering *Hrasva* vs. *Dirgha* vowels (`अ/आ`, `इ/ई`, `उ/ऊ`), `ऋ`, `अं/अः`, `क/ख/ग/घ`, `ट vs. त`, and `श/ष/स`.
- **Dual-Engine Architecture:**
  - **Public Browser Mode (Zero-Key):** Works out of the box on **GitHub Pages** or any browser using Web Speech API & SpeechSynthesis—so anyone can play without needing an API key.
  - **Indus / Sarvam AI Live Mode (Optional):** Drop a `SARVAM_API_KEY` into `.env` and run `python server.py` to power the arena with **Saaras (`saaras:v4` verbatim)** STT, **Bulbul (`bulbul:v4-flash`)** TTS, and **Sarvam 105B** twister generation.
- **Indus Twister Studio:** Generate custom tongue twisters via Sarvam 105B or copy a pre-formatted prompt straight into [indus.sarvam.ai](https://indus.sarvam.ai/) and import your own challenges.

---

## Quick Start (Local)

Requires **Python 3** (uses standard library only—no `pip install` needed).

```powershell
# 1. (Optional) Add your Sarvam AI key for Saaras/Bulbul/Sarvam-105B mode
copy .env.example .env

# 2. Start the local server
python server.py
```

Open **http://127.0.0.1:8000** in Chrome or Edge for full microphone + Web Speech support.

---

## Deploy Free for Everyone (GitHub + GitHub Pages)

1. Never commit `.env` (already excluded in `.gitignore`).
2. Push this folder to a public GitHub repository:
   ```powershell
   git init
   git add .
   git commit -m "SwaraBattle: Multilingual Tongue-Twister Arena for IITB Techfest"
   git branch -M main
   git remote add origin https://github.com/<your-username>/swara-battle.git
   git push -u origin main
   ```
3. In your GitHub repo, go to **Settings → Pages → Deploy from branch (`main` / `/root`)**.
4. Share the live `https://<your-username>.github.io/swara-battle/` link and GitHub repo URL in your IIT Bombay Techfest submission!

---

## Project Structure

- `index.html` — Single-page arena, Swaram Lab, Indus Studio, and Leaderboard UI
- `styles.css` — Responsive dark theme with waveform & diff styling
- `twisters.js` — Curated Sanskrit, Hindi, Marathi, Tamil, Bengali, Telugu & Hinglish twisters + Swara drills
- `app.js` — Game loop, audio waveform visualizer, Levenshtein + Swara scoring engine, and API integration
- `server.py` — Zero-dependency Python HTTP server & optional Sarvam AI proxy
