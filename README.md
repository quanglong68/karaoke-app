# Karaoke Battle — Real-Time Multiplayer Karaoke & AI Pitch-Scoring Web App

[![CI](https://github.com/quanglong68/karaoke-app/actions/workflows/ci.yml/badge.svg)](https://github.com/quanglong68/karaoke-app/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-amber.svg)](./LICENSE)
[![Live Demo](https://img.shields.io/badge/Live-karaoke.adapt.id.vn-2d6a4f)](https://karaoke.adapt.id.vn)

> **Live App:** [https://karaoke.adapt.id.vn](https://karaoke.adapt.id.vn) · **API:** [https://karaoke-api.adapt.id.vn](https://karaoke-api.adapt.id.vn)

![Karaoke Battle Cozy Lobby](./frontend/public/images/lobby-bg.webp)

---

## 1. Product Problem & Value Proposition

Online social singing over generic voice calls breaks down quickly: audio desyncs, players talk over each other without turn coordination, there is no objective scoring feedback, and heavy native app installs create drop-off for casual friend groups.

**Karaoke Battle** solves this as a zero-install, browser-native multiplayer karaoke arena:
- **30-Second Zero-Friction Trial (Solo AI Challenge):** First-time visitors and reviewers can click **Hát thử Solo AI ngay (không cần đăng nhập)** or **Thử thách Solo** to test real-time pitch tracking and AI scoring across curated demo tracks immediately — no registration or room wait required.
- **Turn-Based Multiplayer Stage:** Friends open a room (4 players standard, up to 8 with VIP pass), race the buzzer to claim the mic, sing with live WebRTC voice chat and animated stage gifts, and compete on a round-by-round leaderboard.
- **Objective, Fair AI Evaluation:** Combines **key-invariant melody pitch scoring** with **Vietnamese lyric matching**, so male and female voices in different octaves are judged fairly without requiring raw vocal uploads during gameplay.

---

## 2. Core User Flow & Room State Machine

```text
[Welcome / Lobby]
   ├── 1-Click Solo AI Challenge (/solo) ──► Listen ──► Countdown ──► Live Pitch Tracking ──► AI Score Breakdown
   └── Multiplayer Room (/room/:id)
          └── READY ──► LISTEN (synchronized clip) ──► BUZZER (server-side mic lock)
                  ──► COUNTDOWN ──► SINGING (WebRTC voice + pitch capture + stage gifts)
                  ──► EVALUATION (Pitch DTW + Lyric match) ──► NEXT ROUND / END-GAME PODIUM
```

- **Guest vs. Registered Account Isolation:** Guests can join rooms or sing Solo immediately without friction. Registered accounts (Username/Password or Google OAuth2) unlock custom avatars, 2-way friend requests, live room invites, 7-day check-in rewards, and a persistent MicXu wallet.

---

## 3. AI Scoring & Anti-Cheat Architecture

| Mechanism | Engineering Implementation | Product / Integrity Goal |
| :--- | :--- | :--- |
| **Low-Memory ONNX Vocal Separation (`≤ 1.55GB RAM`)** | Internal Python audio preprocessing pipeline performs ONNX-based vocal/instrumental separation and extracts reference F0 pitch contours for the curated internal demo song library, tuned to run safely inside a strict `1.55GB` container memory ceiling. | Produces clean reference vocal pitch curves without needing expensive GPU servers. |
| **Browser Pitch Tracking (`usePitchCapture`)** | Real-time Web Audio API pitch contour extraction runs directly in the singer's browser during the performance window. | Sub-frame visual feedback for the singer and minimal server bandwidth (sends compact pitch contour arrays instead of raw PCM streams). |
| **Key-Invariant Melody Scoring (DTW)** | Server normalizes singer and reference pitch contours into relative semitone intervals and computes Dynamic Time Warping (DTW) alignment alongside Vietnamese lyric similarity. | Fairly scores singers across different vocal ranges/octaves while preventing monotone humming from gaming the score. |
| **Server-Side Mic Lock** | Spring Boot STOMP room engine enforces atomic buzzer ownership (`synchronized` room state + session token validation) and server-side performance timers. | Eliminates race conditions, double-mic hijacking, and client-side timer tampering. |
| **F5 / Refresh Recovery** | Active `sessionToken`, `roomId`, and player seat state persist across browser reloads; reconnecting clients resync directly to the live phase, timer, and scoreboard. | Prevents accidental refreshes or flaky mobile networks from kicking players out of a match. |

---

## 4. Payments, Social Economy & Compliance

- **Transparent SePay VietQR Checkout:** Live VietQR order generation with `20`-minute expiry, constant-time API key verification (`MessageDigest.isEqual`) on `POST /api/support/sepay-webhook`, and pessimistic DB row locking (`FOR UPDATE`) for idempotent credit delivery.
- **100% Real Transaction Integrity:** Monthly server fund metrics and the Top Supporter board are aggregated strictly from verified `PAID` database records — zero hardcoded baseline amounts or synthetic donor seeds.
- **WebRTC NAT Traversal:** Dynamic HMAC-authenticated Coturn TURN credentials issued via `/api/rooms/ice-servers` keep voice chat stable across 4G/5G/Wi-Fi.

---

## 5. Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, TypeScript 5.9, Vite 7, React Router v7, SockJS + STOMP, WebRTC, Web Audio API, Vitest + React Testing Library |
| **Backend** | Java 21, Spring Boot 4.0, Spring WebSocket (STOMP), Spring Data JPA, Flyway, JUnit 5 + Mockito |
| **Database** | PostgreSQL 16 |
| **Audio & Media** | Internal Python 3.12 audio processing worker (ONNX vocal separation & F0 pitch-contour extraction for curated demo tracks), Cloudinary CDN, Coturn TURN |
| **Deployment & CI** | Vercel (Frontend SPA) · Azure Linux VM (Docker Compose + Caddy HTTPS) · GitHub Actions CI |

---

## 6. Repository Layout

```text
karaoke-app/
├── .github/workflows/ci.yml # Automated Backend (Maven) + Frontend (Lint, Typecheck, Vitest, Build, Audit)
├── backend/                 # Spring Boot 4 / Java 21 API, STOMP broker, Flyway migrations, internal audio worker
├── frontend/                # React 19 / TypeScript / Vite SPA
├── docs/design/             # Product & architecture specs
├── docker-compose.yml       # Local development stack
├── docker-compose.prod.yml  # Production Docker Compose stack
└── LICENSE                  # MIT License
```

---

## 7. Local Development & Automated Tests

### Backend (Java 21 + Maven)
```bash
cd backend
./mvnw test
./mvnw spring-boot:run
```

### Frontend (Node 22 + Vite + Vitest)
```bash
cd frontend
npm install
npm run lint
npx tsc -b
npm test
npm run build
```
