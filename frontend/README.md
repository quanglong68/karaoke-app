# Karaoke Battle — Frontend SPA

Live App: **[https://karaoke.adapt.id.vn](https://karaoke.adapt.id.vn)**

React 19 + TypeScript + Vite 7 single-page application for **Karaoke Battle** — featuring cozy retro-pixel UI, real-time STOMP room sync, WebRTC voice chat, live microphone pitch capture, Daily Solo Challenge, Friends & Avatar management, MicXu Gift Shop, and VietQR server support checkout.

---

## Tech Stack

- **UI & Routing**: React 19.2, TypeScript 5.9, React Router v7, custom responsive CSS design system (`Baloo 2` + `Pixelify Sans`)
- **Real-Time & Audio**: `sockjs-client` + `stompjs`, WebRTC (`RTCPeerConnection` + dynamic Coturn ICE/TURN), Web Audio API pitch capture
- **Testing & Tooling**: Vite 7, ESLint 9, Vitest 5, React Testing Library, jsdom

---

## Directory Overview

```text
src/
├── components/
│   ├── admin/     # Song library, upload/trim workflow, AI & game configuration
│   ├── game/      # Stage, buzzer, performance panel, chat, leaderboard, end-game podium
│   ├── gift/      # Gift shop modal, 7-day check-in, stage gift overlay
│   ├── lobby/     # Room browser & join modals
│   ├── player/    # Welcome auth gate, Google OAuth, profile/avatar editor, friends & invites
│   ├── solo/      # Daily Solo Challenge selector & leaderboard
│   ├── support/   # Real-data server fund progress, Top Supporters, VietQR checkout
│   └── ui/        # Portaled opaque Modal, Toast, PixelIcon, Mascot, maintenance banner
├── context/       # PlayerAuthContext (session, friends, live invite notifications)
├── hooks/         # WebSocket room state, WebRTC voice, real-time pitch capture
├── pages/         # LobbyPage, RoomPage, SoloGamePage, AdminPage
└── services/      # Axios API clients for rooms, auth, friends, gifts, solo, support, admin
```

---

## Scripts

```bash
npm install        # Install dependencies
npm run dev        # Start Vite dev server (default: http://localhost:5173)
npm run lint       # Run ESLint across src/
npm test           # Run Vitest unit & component tests
npm run build      # Build production bundle into dist/
```

Configure `VITE_API_BASE_URL` in `.env` (defaults to `http://localhost:8080` in development).
