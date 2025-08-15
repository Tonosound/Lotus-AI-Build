# Lotus 2 — Solo (Stackblitz-ready)
Single-page Lotus 2 (UI + Vapi voice) with weekly 8-hour cap per IP. No links or buttons.

## Setup on Stackblitz
1) Create a new Vite + React + TS project (or just paste these files).
2) Project → **Secrets** → add:
   VITE_VAPI_PUBLIC_KEY = YOUR_VAPI_PUBLIC_KEY
3) Run. Tap the orb to connect.

## Notes
- Time starts on first connection and cannot be reset by reload.
- Auto-pauses after ~60s of no activity or when the tab is hidden.
- Storage key: `lotus2-weekly-{ip}-{YYYY-Www}` (ISO week).
- Adjust model/voice in `src/lotus2-solo.tsx` → `startCall()`.
