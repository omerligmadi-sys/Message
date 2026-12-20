# Character Messenger

A local-first character chat PWA built with React, Vite, TypeScript, Dexie and a Netlify Function.

## Deploy
- Build command: `npm run build`
- Publish directory: `dist`
- Set `GEMINI_API_KEY` in Netlify site environment variables. Never put the API key in frontend files or GitHub.
- Optional `GEMINI_MODEL`; default is `gemini-3.5-flash-lite`. Check Google AI Studio for the models and free-tier quotas available to your account.

## Local data
Characters, chats, messages and settings are stored in this browser's IndexedDB. The app requests persistent browser storage when supported, but browsers can still remove site data. Use Settings → Data and privacy → Export JSON regularly. Import JSON restores a backup on the current browser.

## Included character profiles
Adds the requested 11 Uma Musume characters without overwriting existing characters or user-created profiles. Group conversations can receive replies from multiple selected members in sequence. Conversation context and a compact memory summary are retained locally per chat.

## Important
This app does not have cross-device account sync. The Gemini API key must be configured in Netlify environment variables. The app cannot work with AI until that server-side variable is configured. API quotas and availability depend on Google AI Studio account and model. Have an adult manage API keys and billing.
