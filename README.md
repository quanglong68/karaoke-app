# Karaoke Battle — Real-Time Multiplayer Singing & Pitch-Scoring Web App

Live App: **[https://karaoke.adapt.id.vn](https://karaoke.adapt.id.vn)**  
Backend API: **[https://karaoke-api.adapt.id.vn](https://karaoke-api.adapt.id.vn)**

Karaoke Battle is a full-stack real-time multiplayer karaoke game where players join rooms, claim the mic, sing along with synchronized video/lyrics, chat over WebRTC voice, send animated stage gifts, and get scored live on both **pitch accuracy** and **lyric matching**.

---

## Key Features

- **Real-Time Multiplayer Rooms (STOMP over WebSocket)**:
  - Turn-based buzzer & live singing stage supporting Guest play or Registered accounts, custom room rules, synchronized playback, and live leaderboards.
  - **Daily Solo Challenge**: 3-song random or custom-picked solo run with a daily leaderboard.
- **Audio Pitch & Lyric Scoring**:
  - Client-side real-time pitch contour capture (`usePitchCapture`) compared against pre-extracted vocal pitch contours stored in PostgreSQL, combined with Vietnamese lyric similarity scoring.
  - Admin song ingestion pipeline (`smart_song_worker.py`) with automated vocal/instrumental analysis and segment trimming.
- **WebRTC Voice Chat across 4G/5G/Wi-Fi**:
  - Dynamic HMAC-authenticated Coturn TURN credentials issued via `/api/rooms/ice-servers` for reliable NAT traversal.
- **Player Accounts, Avatars, Friends & MicXu Economy**:
  - Username/password + Google OAuth2 login, preset & Cloudinary custom avatars, 2-way friend requests and live room invites (with strict Guest isolation).
  - 7-day check-in rewards, stage gift animations, MicXu wallet, and VIP 8-player room passes.
- **Transparent SePay VietQR Payments**:
  - Live VietQR order generation and constant-time verified SePay webhook processing (`POST /api/support/sepay-webhook`).
  - Monthly server fund progress and Top Supporter leaderboard reflect **100% verified paid database transactions** with zero synthetic/mocked revenue.

---

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| Frontend | React 19, TypeScript, Vite 7, React Router v7, SockJS + STOMP, Vitest |
| Backend | Java 21, Spring Boot 4.0, Spring WebSocket (STOMP), Spring Data JPA, Flyway |
| Database | PostgreSQL 16 |
| Media & Audio | Python 3.12 audio worker (`yt-dlp`, vocal/pitch extraction), Cloudinary, Coturn TURN |
| Hosting | Vercel (Frontend SPA) + Azure Linux VM (Docker Compose + Caddy HTTPS) |

---

## Repository Layout

```text
karaoke-app/
├── backend/                # Spring Boot 4 / Java 21 API, WebSocket broker, Flyway migrations, Python audio worker
├── frontend/               # React 19 / TypeScript / Vite SPA
├── docker-compose.yml      # Local development stack
└── docker-compose.prod.yml # Production Docker Compose stack (backend, PostgreSQL, PO-Token sidecar)
```

---

## Local Development

### Backend
```bash
cd backend
./mvnw test
./mvnw spring-boot:run
```

### Frontend
```bash
cd frontend
npm install
npm run dev
```

### Frontend Quality Checks
```bash
cd frontend
npm run lint
npm test
npm run build
```
