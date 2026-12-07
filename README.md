# PrepSync

**Full-stack technical interview preparation, live peer collaboration, and developer community platform across Web & Mobile.**  
AI interviewer. Real-time peer mock interviews. Collaborative coding & whiteboarding. Domain study lounges. Developer feed, video catalog, and live streams. Track interview readiness as a measurable performance metric.

PrepSync unifies fragmented interview prep tools into one closed-loop system spanning **Practice**, **Real-Time Collaboration**, **Community**, and **Analytics** — built as a shared-types TypeScript monorepo for **Web (React + Vite)** and **Mobile (React Native + Expo Go)**.

> For deep architectural details, High-Level & Low-Level Design (HLD/LLD), Data Flow Diagrams (DFD), Sequence Diagrams, and MongoDB ER Database Schema, see **[SYSTEM_DESIGN.md](./SYSTEM_DESIGN.md)**.

---

## Core Capabilities

### 1. AI Interview Simulator
Structured domain-calibrated mock interviews powered by **Groq LLM** (`groq-sdk` with multi-model automatic fallback: `openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`, `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`):
- Supports 5 core engineering domains: **DSA**, **System Design**, **Backend**, **Conceptual CS**, and **Behavioural**
- Configurable difficulty (`easy`, `medium`, `hard`, `faang`) and session duration (`10–120` min)
- Contextual follow-up questions with voice synthesis / speech support
- Structured **6-dimension evaluation report** (`0–100` each):
  - Correctness
  - Approach Quality
  - Time & Space Efficiency
  - Communication Clarity
  - Problem Decomposition
  - Edge Case Handling
- Actionable mistakes identified, strong answer examples, recommended review topics, and automatic **Readiness Index** updates

---

### 2. Peer Interview Rooms (1-on-1 Live Simulation)
Live collaborative interview rooms with 6-character invite codes (`waiting` → `active` → `ended`):
- **1-on-1 WebRTC Video & Audio** (`RTCPeerConnection` over Socket.IO signaling, Google STUN + configurable TURN relay)
- **Live Collaborative Code Editor:** **Monaco Editor** on Web + pure-JS **Yjs CRDT** sync (`editor:join` / `editor:update`) across both Web and Mobile (`yjs` with Metro `isomorphic-webcrypto` shim) and debounced MongoDB persistence
- **Multi-Language Execution Sandbox:** Powered by **Wandbox API** supporting **JavaScript, TypeScript, Python, Java, C++, C, Go, and Rust** with stdin & stdout/stderr capture
- **Real-Time Interactive Whiteboard:** Two-way live-synced drawing/diagramming across Web Canvas and Mobile `react-native-svg` (`PanResponder`)
- **Live Role Switching** (`interviewer` ↔ `candidate`), **in-room chat**, and **post-session peer ratings**

---

### 3. Domain Study Groups & Study Lounges
Five persistent engineering communities (**DSA**, **System Design**, **Backend**, **Conceptual CS**, **Behavioural**):
- Real-time group chat with **quote replies**, message search, and delivery receipts
- **Rich Media Sharing:** Camera photos, photo library, video recording/library, audio files, microphone voice notes, and documents (PDF, DOCX, PPT, TXT, ZIP, etc.) stored on **Cloudinary**
- Interactive **in-chat polls** with live vote percentages
- **Study Lounge** presence & chat tab
- Multi-participant **Group Video Calls** powered by **LiveKit Cloud SFU** (`livekit-client` + `@livekit/components-react`)

---

### 4. Direct Messages & Live 1-on-1 Calling
Discord-style peer discovery and private messaging:
- Unique **PrepSync IDs** (`username#1234`, auto-generated and customizable) for platform-wide user search
- Real-time DM threads with typing indicators, quote replies, emoji reactions (`❤️`, `👍`, `🔥`, `😂`, `🎯`), and read receipts (`✓` / `✓✓`)
- Full media parity matching Group Chat: **images, videos, voice recordings, audio files, and documents**
- One-tap **Peer Room creation** directly inside a DM thread
- Live **WebRTC Audio & Video Calling** with incoming call ring alerts

---

### 5. Community Hub (Social Feed, Topic Clubs, Watch & Live)
- **Social Feed:** Text, image/video media, syntax-highlighted code snippets, polls, quote-reposts, `#hashtag` auto-extraction, trending tags, bookmarks, and **Following / Followers** social graph with peer profile modals
- **Topic Communities / Clubs:** Create public study clubs, join/leave, post inside per-club feeds, and browse member rosters
- **Watch (Video Catalog):** YouTube-style recorded talks & walkthroughs with Cloudinary auto-thumbnails, chapter timestamps, like/dislike, Watch Later, channel subscriptions, recommended videos, and nested threaded comments
- **Live Streams:** Kick-style live coding & study broadcasts powered by **LiveKit SFU**, real-time stream chat, quick emotes, concurrent & peak viewer tracking, pinned host messages, and instant follower Go-Live notifications

---

### 6. Performance Intelligence Dashboard
- **Overall & Domain Readiness Index** (`0–100` weighted metrics)
- **Weakness Radar Chart** (`react-native-svg` on mobile, SVG/Recharts-free custom visualization on Web)
- **Weekly Goal Progress Ring** & **Activity Heatmap** (365-day on Web, 14-week grid on Mobile)
- **Practice Streaks**, **Session History**, and scheduled **Peer Percentile** background scoring

---

### 7. Mobile App (Expo Go Ready)
Cross-platform companion app in [apps/mobile](./apps/mobile) built with **React Native (`0.88.1`) + Expo (`~58.1.1`)** specifically engineered to run directly in **stock Expo Go** (no custom native C++ builds required):
- Encrypted token persistence (`expo-secure-store`) with dual mobile JSON refresh rotation
- Native camera, photo/video library, document picker, audio recording (`expo-audio`), speech synthesis (`expo-speech`), and haptic feedback (`expo-haptics`)
- Yjs CRDT collaborative code editor + `react-native-svg` interactive Whiteboard
- Seamless Chrome Custom Tab / Safari View Controller bridges (`expo-web-browser` with `#token=` hydration) for WebRTC & LiveKit audio/video calls and live broadcasts

---

## Full-Stack Tech Stack

| Layer | Technologies |
|---|---|
| **Monorepo & Shared** | `pnpm` Workspaces, **TypeScript 5**, `@prepsync/shared` (shared domain types, rubrics, constants) |
| **Web Frontend** | **React 18**, **Vite 5**, **React Router v6**, **Tailwind CSS**, **Zustand**, **TanStack React Query**, **Axios**, **Monaco Editor** |
| **Mobile App** | **React Native**, **Expo SDK 58**, **React Navigation v7**, **Zustand**, `react-native-svg`, Expo Media/Audio/SecureStore |
| **Backend API** | **Node.js**, **Express**, **Socket.IO**, **Helmet**, **CORS**, **Express Rate Limit**, `compression`, `morgan` |
| **Databases & Cache** | **MongoDB** (**Mongoose 8**), **Redis** (`ioredis`) |
| **Authentication** | **JWT** (short-lived access + rotating refresh tokens), **bcrypt**, **Google OAuth 2.0** (`passport`), Email OTP & Magic Links |
| **Real-Time & Video** | **Socket.IO** (chat, presence, notifications, whiteboard, WebRTC signaling), **Yjs CRDT**, **WebRTC**, **LiveKit Cloud SFU** |
| **AI & Sandbox** | **Groq SDK** (AI questioning & structured evaluation), **Wandbox API** (8-language code runner) |
| **Media & Email** | **Cloudinary** (signed client-direct uploads + `f_auto,q_auto` CDN delivery), **Resend** (transactional emails) |
| **Testing & Quality** | **Vitest** + `mongodb-memory-server` (API integration tests), **Playwright** (E2E tests), **ESLint** |

---

## Monorepo Structure

```text
PrepSync/
├── apps/
│   ├── api/                 # Express REST API, Socket.IO server, Mongoose models, Groq AI, LiveKit tokens
│   │   ├── src/config/      # Env validation, MongoDB, Redis, Passport OAuth, CORS policy
│   │   ├── src/controllers/ # Auth, User, Session, Room, Group, DM, Social, Community, Video, Stream, Upload, Code
│   │   ├── src/models/      # 12 Mongoose schemas (User, Session, Room, DM, GroupMessage, Post, Video, LiveStream...)
│   │   ├── src/routes/      # Modular Express routers + rate limiting
│   │   ├── src/services/    # Groq AI interview & evaluation pipeline
│   │   └── src/socket/      # Socket.IO namespaces/rooms (Yjs CRDT, Whiteboard, WebRTC, DMs, Groups, Notifications)
│   ├── web/                 # React + Vite + Tailwind web client
│   │   ├── src/features/    # Feature modules (ai-room, peer-room, groups, dms, feed, communities, watch, stream, dashboard)
│   │   ├── src/routes.ts    # Centralized lazy route loaders + hover/idle chunk & query prefetching
│   │   └── src/services/    # Typed API, Socket.IO, LiveKit, Yjs provider & Cloudinary upload services
│   └── mobile/              # React Native + Expo SDK 58 mobile client (Expo Go compatible)
│       ├── src/screens/     # Mobile screens with Web feature parity
│       ├── src/components/  # SmartImage, VoicePlayer, WeaknessRadar, NotificationsModal, Icons
│       ├── src/shims/       # Pure-JS isomorphic-webcrypto Metro shim for Yjs inside Expo Go
│       └── metro.config.js  # Monorepo symlink resolver + Metro shims
├── packages/
│   └── shared/              # Shared TypeScript interfaces & domain enums (@prepsync/shared)
├── e2e/                     # Playwright end-to-end tests
├── README.md
└── SYSTEM_DESIGN.md         # HLD, LLD, DFDs, Sequence Diagrams, and Database Schema / ER Design
```

---

## Engineering & Performance Highlights

- **Zero-Loader Smooth Web Navigation:** Moved `<Suspense>` inside persistent `AppLayout` / `CommunityLayout` shells, added `requestIdleCallback` + hover/focus prefetching (`routes.ts`) for both JS chunks and initial TanStack Query caches, and split heavy vendor bundles (`vendor-monaco` 2.6 MB, `vendor-livekit` 514 KB, `vendor-react`, `vendor-query`, `vendor-socket`) so the main entry bundle is lightweight (`~92 KB`).
- **Dual Real-Time Media Topology:** Native **WebRTC** mesh for zero-server-cost 1-on-1 DM calls & Peer Rooms; **LiveKit SFU** for scalable multi-party Domain Group calls and low-latency Kick-style broadcasts.
- **Cross-Platform Cloudinary Delivery:** Signed direct uploads from Web and Mobile with automatic `f_auto,q_auto` image normalization (transparently decoding `.heic`/`.heif` mobile photos across Android and Chrome).
- **Atomic Social Graph & Self-Healing Network Queries:** Follow/unfollow operations use MongoDB `$addToSet` / `$pull` with read-time deduplication in `GET /users/me/network` to guarantee zero duplicate entries even under concurrent taps.

---

## Local Development Setup

### Prerequisites
- Node.js `>= 18.0.0` (tested on Node `20+`)
- `pnpm >= 8.0.0`
- MongoDB (Atlas or local) & Redis
- Accounts/keys for Groq, Cloudinary, LiveKit, Resend, and (optionally) Google OAuth & TURN

### 1. Install Dependencies
```bash
pnpm install
```

### 2. Configure Environment Variables
Copy and populate the example env files:
- `apps/api/.env` from `apps/api/.env.example` (`MONGODB_URI`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `GROQ_API_KEY`, `CLOUDINARY_*`, `LIVEKIT_*`, `RESEND_API_KEY`, `GOOGLE_*`, `CLIENT_URL`)
- `apps/web/.env` (`VITE_LIVEKIT_URL`, optional `VITE_API_URL`, optional `VITE_TURN_URL` / `VITE_TURN_USERNAME` / `VITE_TURN_CREDENTIAL`)
- `apps/mobile/.env` from `apps/mobile/.env.example` (`EXPO_PUBLIC_API_URL=http://<YOUR_LAN_IP>:3001`, optional `EXPO_PUBLIC_WEB_URL`)

### 3. Run Development Servers
```bash
# Start API (:3001) + Web (:5173, LAN exposed via host: true) in parallel
pnpm dev

# Or start services individually
pnpm dev:api
pnpm dev:web
pnpm dev:mobile   # Starts Expo Metro bundler for Expo Go
```

### 4. Quality & Verification Commands
```bash
# Workspace builds (shared, web, api)
pnpm run build

# Strict lint across api, web, and mobile (--max-warnings 0)
pnpm run lint

# Typechecking
pnpm --filter @prepsync/mobile typecheck
pnpm --filter api exec tsc --noEmit

# API integration tests (Vitest + MongoMemoryServer)
pnpm run test

# End-to-end tests (Playwright)
pnpm run test:e2e
```

---

## Security Controls
- Short-lived JWT access tokens + rotating refresh tokens (`httpOnly` cookies on Web, `SecureStore` JSON body rotation on Mobile)
- Multi-device session revocation (`POST /users/me/revoke-sessions`)
- `bcrypt` password hashing + login brute-force lockout (`loginAttempts` / `lockUntil`)
- Signed SHA-1 Cloudinary upload signatures (`POST /upload/signature`) — API secret never leaves the backend
- `helmet`, origin-checked `cors` (`CLIENT_URL`, `MOBILE_ALLOWED_ORIGINS`, LAN dev patterns), and tiered `express-rate-limit` middleware (`authLimiter`, `writeLimiter`, `aiLimiter`)

---

## License
MIT
