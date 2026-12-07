# PrepSync — System Design (HLD, LLD, DFD & Database Schema)

This document details the production architecture, Low-Level Design (LLD), Data Flow Diagrams (DFD), Real-Time Protocols, and MongoDB Entity-Relationship Schema of **PrepSync**, strictly reflecting the implemented codebase across `apps/api`, `apps/web`, `apps/mobile`, and `packages/shared`.

---

## 1. High-Level Design (HLD)

PrepSync uses a **modular monolith + event-driven WebSocket backend** paired with dedicated real-time external infrastructure (**LiveKit SFU**, **WebRTC P2P + TURN**, **Groq LLM**, **Cloudinary CDN**, and **Wandbox Execution Sandbox**).

### 1.1 System Architecture Diagram

```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        WEB["Web App (React 18 + Vite + Tailwind + TanStack Query)"]
        MOB["Mobile App (React Native + Expo Go + expo-web-browser)"]
    end

    subgraph RealtimeMedia["Peer & SFU Media Plane"]
        WEBRTC["WebRTC P2P Mesh (STUN + Optional TURN)"]
        LIVEKIT["LiveKit Cloud SFU (Group Calls & Live Streams)"]
    end

    subgraph Edge["API & Realtime Server (Node.js + Express + Socket.IO)"]
        GW["HTTP Middleware (Helmet + CORS + Compression + Rate Limit)"]
        AUTH["Auth & Session Engine (JWT + Refresh Rotation + Passport Google OAuth)"]
        REST["Domain Controllers (Rooms, Sessions, Groups, DMs, Social, Watch, Streams, Upload)"]
        WS["Socket.IO Server (Room/DM/Group Chat, Yjs CRDT, Whiteboard, WebRTC Signaling)"]
        JOBS["Background Jobs (Peer Percentile Scheduler)"]
    end

    subgraph Persistence["Storage & Cache"]
        MONGO[("MongoDB Atlas (12 Collections)")]
        REDIS[("Redis / ioredis (Cache & Ephemeral State)")]
    end

    subgraph External["Managed Cloud Services"]
        GROQ["Groq LLM API (AI Questions & 6-Dim Evaluation)"]
        CLOUD["Cloudinary CDN (Signed Media Uploads + f_auto,q_auto)"]
        WANDBOX["Wandbox API (8-Lang Code Execution)"]
        RESEND["Resend API (OTP, Magic Link, DM Emails)"]
    end

    WEB -->|"HTTPS / REST"| GW
    MOB -->|"HTTPS / REST (x-client-type: mobile)"| GW
    WEB <-->|"WSS Socket.IO"| WS
    MOB <-->|"WSS Socket.IO"| WS

    WEB <-->|"DTLS / SRTP"| WEBRTC
    WEB <-->|"SFU WebRTC"| LIVEKIT
    MOB -->|"Chrome Custom Tab / Safari VC (#token)"| WEBRTC
    MOB -->|"Chrome Custom Tab / Safari VC (#token)"| LIVEKIT

    GW --> AUTH
    GW --> REST
    AUTH --> MONGO
    REST --> MONGO
    REST --> REDIS
    WS --> MONGO
    JOBS --> MONGO

    REST -->|"LLM Inference"| GROQ
    REST -->|"Code Sandbox"| WANDBOX
    REST -->|"Mint LiveKit JWT"| LIVEKIT
    REST -->|"SHA-1 Upload Signature"| CLOUD
    WEB -->|"Direct Multipart Upload"| CLOUD
    MOB -->|"Direct Multipart Upload"| CLOUD
    REST -->|"Transactional Mail"| RESEND
```

---

### 1.2 Key Architectural Tradeoffs & Engineering Decisions

| Decision | Choice Implemented | Rationale |
|---|---|---|
| **Dual Video Architecture** | **Native WebRTC P2P** for 1-on-1 DM calls & Peer Rooms; **LiveKit SFU** for Domain Group calls & Live Streams | 1-on-1 calls avoid SFU bandwidth costs via direct P2P (with TURN fallback); multi-user calls and live broadcasts avoid $O(N^2)$ mesh upload limits using LiveKit SFU. |
| **CRDT Collaboration** | **Yjs (`Y.Doc`)** synced over Socket.IO (`editor:join` / `editor:update`) + **3s debounced MongoDB save** | Guarantees conflict-free concurrent edits across Web Monaco and Mobile React Native without building a separate OT lock server. |
| **Mobile Expo Go Compatibility** | **Pure-JS Yjs + Metro `isomorphic-webcrypto` shim** + `expo-web-browser` WebRTC/LiveKit bridge | Keeps 100% compatibility with stock **Expo Go** (zero custom C++ native builds required) while delivering full collaborative coding, SVG whiteboard, audio/video calls, and streams. |
| **Client-Direct Media Pipeline** | Backend generates short-lived **Cloudinary SHA-1 signatures** (`/upload/signature`); clients upload directly to Cloudinary CDN | Offloads multi-megabyte video/audio/image uploads from the Express event loop while keeping `CLOUDINARY_API_SECRET` strictly server-side; `f_auto,q_auto` decodes mobile `.heic` photos universally. |
| **Web Navigation Performance** | Persistent `AppLayout` / `CommunityLayout` + **layout-scoped `Suspense`**, Vite **`manualChunks`**, hover/idle prefetch (`routes.ts`), and **TanStack Query** cache | Prevents layout teardowns and full-page spinner flashes; isolates `monaco-editor` (~2.6 MB) and `livekit-client` (~514 KB) into lazy vendor chunks while keeping `index` entry at `~92 KB`. |
| **Dual Client Auth** | **`httpOnly` cookies** on Web + **`SecureStore` JSON refresh rotation** (`x-client-type: mobile`) on Mobile | Mitigates XSS cookie theft on Web browsers while supporting stateless native clients where browser cookies don't apply. |

---

## 2. Data Flow Diagrams (DFD)

### 2.1 Level 0 — System Context DFD

```mermaid
flowchart LR
    U(["Authenticated User / Guest"])
    PS["0. PrepSync Platform (Web + Mobile + API + Socket.IO)"]
    AI["Groq AI Engine"]
    SFU["LiveKit & WebRTC Peers"]
    CDN["Cloudinary Media CDN"]
    EXEC["Wandbox Code Compiler"]
    MAIL["Resend Email Service"]
    DB[("MongoDB + Redis")]

    U -->|"Auth, Practice Turns, Code, Media, Social Posts, Streams"| PS
    PS -->|"Real-Time Chat, Evaluation Reports, Dashboards, Notifications"| U
    PS <-->|"Prompts / Rubric JSON"| AI
    PS <-->|"Room Tokens & Media Streams"| SFU
    PS <-->|"Upload Signatures & Assets"| CDN
    PS <-->|"Source Code / Output"| EXEC
    PS -->|"OTP, Magic Links, DM Alerts"| MAIL
    PS <-->|"CRUD & Cache"| DB
```

---

### 2.2 Level 1 — Core Subsystem Data Flow

```mermaid
flowchart TB
    CLIENT["Web / Mobile Client"]

    P1["1.0 Auth & Identity (JWT, OAuth, PrepSync ID)"]
    P2["2.0 AI Interview & Readiness Pipeline"]
    P3["3.0 Peer Room (CRDT Code + Whiteboard + Sandbox)"]
    P4["4.0 Messaging (Groups + DMs + Notifications)"]
    P5["5.0 Community Hub (Feed, Clubs, Watch, Live Streams)"]
    P6["6.0 Direct Media Upload Pipeline"]

    D1[("Users & AuthTokens")]
    D2[("Sessions & Rooms")]
    D3[("GroupMessages, DMThreads, DMMessages & Notifications")]
    D4[("Posts, Communities, Videos, LiveStreams, Comments")]

    CLIENT <-->|"Login / Refresh / Profile / Network"| P1
    P1 <--> D1

    CLIENT <-->|"Start Session / Turns / Complete"| P2
    P2 -->|"Prompt + Rubric"| GROQ["Groq API"]
    GROQ -->|"Question / 6-Dim Scores"| P2
    P2 <--> D2
    P2 -->|"Weighted Domain Update"| D1

    CLIENT <-->|"Socket Yjs + Whiteboard + Execute"| P3
    P3 <--> D2
    P3 -->|"Compile & Run"| WANDBOX["Wandbox API"]

    CLIENT <-->|"REST + Socket.IO Events"| P4
    P4 <--> D3

    CLIENT <-->|"Posts, Votes, Clubs, Videos, LiveKit Token"| P5
    P5 <--> D4
    P5 -->|"Host Follower Alerts"| D3

    CLIENT -->|"1. Request Signature"| P6
    P6 -->|"2. SHA-1 Signed Params"| CLIENT
    CLIENT -->|"3. Upload Binary"| CLOUD["Cloudinary CDN"]
    CLOUD -->|"4. Normalized URL (f_auto,q_auto)"| CLIENT
```

---

## 3. Low-Level Design (LLD) & Sequence Flows

### 3.1 Authentication & Dual-Client Token Rotation Sequence

```mermaid
sequenceDiagram
    actor User
    participant Client as "Web / Mobile Client"
    participant Auth as "Auth Controller (/auth/*)"
    participant Mongo as "MongoDB (User & AuthToken)"
    participant Mail as "Resend Email"

    User->>Client: "Register / Login / Google OAuth / Magic Link"
    Client->>Auth: "POST /auth/login (or /auth/verify-email)"
    Auth->>Mongo: "Find User & check isLocked() / bcrypt.compare()"
    alt "Valid Credentials"
        Auth->>Auth: "Sign short-lived JWT Access Token + opaque Refresh Token"
        Auth->>Mongo: "Push sha256(refreshToken) to User.refreshTokens"
        alt "Web Client"
            Auth-->>Client: "Set httpOnly refreshToken cookie + { accessToken, user }"
        else "Mobile Client (x-client-type: mobile)"
            Auth-->>Client: "Return { accessToken, refreshToken, user } -> Expo SecureStore"
        end
    else "Invalid Password"
        Auth->>Mongo: "Increment loginAttempts (lock 15m if threshold hit)"
        Auth-->>Client: "401 Unauthorized / 423 Locked"
    end

    Note over Client,Mongo: "Token Refresh Rotation (on 401 TOKEN_EXPIRED)"
    Client->>Auth: "POST /auth/refresh (Cookie or JSON body refreshToken)"
    Auth->>Mongo: "Match sha256(token) in User.refreshTokens"
    Auth->>Mongo: "Atomic pull old hash & push rotated token hash (VersionError retry-safe)"
    Auth-->>Client: "New { accessToken, refreshToken }"
```

---

### 3.2 AI Interview Turn & Structured Evaluation LLD

```mermaid
sequenceDiagram
    actor Candidate
    participant UI as "AIRoomPage / AIPracticeScreen"
    participant API as "Session Controller (/sessions)"
    participant AI as "ai.service.ts (Groq Fallback Chain)"
    participant DB as "MongoDB (Session & User)"

    Candidate->>UI: "Select Domain, Difficulty, Duration"
    UI->>API: "POST /sessions { type: 'ai', domain, difficulty, durationMinutes }"
    API->>AI: "generateOpeningQuestion(domain, difficulty)"
    AI->>AI: "Try MODEL_CANDIDATES sequentially (gpt-oss-120b -> qwen3.8 -> llama-3.3-70b -> llama-3.1-8b)"
    AI-->>API: "Calibrated Opening Question"
    API->>DB: "Create Session(status: 'active', transcript: [ai])"
    API-->>UI: "{ session, openingQuestion }"

    loop "Interview Q&A Turns"
        Candidate->>UI: "Submit Spoken/Text Answer + Code Snapshot"
        UI->>API: "POST /sessions/:id/turns { content, type }"
        API->>AI: "generateFollowUp(domain, difficulty, transcript)"
        AI-->>API: "Contextual Follow-up / Probing Question"
        API->>DB: "Append user turn + AI turn to Session.transcript"
        API-->>UI: "{ response, evaluationHint }"
    end

    Candidate->>UI: "Complete Interview"
    UI->>API: "POST /sessions/:id/complete"
    API->>AI: "evaluateSession(domain, difficulty, transcript) [JSON Schema Mode]"
    AI-->>API: "{ overallScore, 6 dimensions, mistakesIdentified, strongAnswerExample, improvementSuggestions, topicsToReview }"
    API->>DB: "Save Session(status: 'completed', evaluationReport, summary)"
    API->>DB: "Update User.readinessIndex[domain], overall, streak & lastActiveDate"
    API-->>UI: "Return Completed Session & EvaluationReportPage Data"
```

---

### 3.3 Peer Room Lifecycle & CRDT Collaboration LLD

#### Room State Machine

```mermaid
stateDiagram-v2
    [*] --> waiting: "POST /rooms (Generate 6-char inviteCode)"
    waiting --> active: "POST /rooms/:id/join (Partner joins -> emit room:partner-joined)"
    waiting --> ended: "PATCH /rooms/:id/end (Host cancels)"
    active --> active: "PATCH /rooms/:id/role (interviewer <-> candidate)"
    active --> active: "Yjs editor:update & whiteboard:update (3s debounced persist)"
    active --> ended: "PATCH /rooms/:id/end (Optional rating -> emit room:ended)"
    ended --> [*]: "MongoDB TTL Auto-Purge (endedAt + 86400s / 24h)"
```

#### CRDT Code, Whiteboard & WebRTC Sequence

```mermaid
sequenceDiagram
    participant Host as "Host (Web Monaco / Mobile Yjs)"
    participant Socket as "Socket.IO Server (socketHandler.ts)"
    participant Doc as "In-Memory Y.Doc Map (activeDocs)"
    participant Mongo as "MongoDB (Room)"
    participant Guest as "Peer (Web / Mobile)"

    Host->>Socket: "editor:join { roomId }"
    Socket->>Doc: "Get or hydrate Y.Doc from Room.code"
    Socket-->>Host: "editor:sync (Uint8Array state vector)"

    Guest->>Socket: "editor:join { roomId }"
    Socket-->>Guest: "editor:sync (Full current Y.Doc state)"

    Host->>Socket: "editor:update { roomId, update[] }"
    Socket->>Doc: "Y.applyUpdate(doc, update)"
    Socket-->>Guest: "Broadcast editor:update (delta bytes)"
    Socket->>Mongo: "Debounced 3000ms Room.findByIdAndUpdate({ code, codeLanguage })"

    Note over Host,Guest: "Whiteboard & WebRTC Signaling"
    Host->>Socket: "whiteboard:update { roomId, objects }"
    Socket-->>Guest: "Broadcast whiteboard:update"
    Host->>Socket: "webrtc:offer / webrtc:ice-candidate"
    Socket-->>Guest: "Forward SDP / ICE -> P2P Media Connected"
```

---

### 3.4 Media Upload, Direct Messages & Live Calling Flow

```mermaid
sequenceDiagram
    actor Caller
    participant App as "Web / Mobile Client"
    participant API as "Express API"
    participant Cloud as "Cloudinary CDN"
    participant Sock as "Socket.IO Server"
    actor Callee

    Note over Caller,Cloud: "Step 1: Signed Media / Voice / Document Attachment"
    Caller->>App: "Attach Image / Video / Audio / Voice / Document"
    App->>API: "POST /upload/signature { folder, resourceType }"
    API-->>App: "{ signature, timestamp, cloudName, apiKey }"
    App->>Cloud: "POST /v1_1/:cloudName/:resourceType/upload"
    Cloud-->>App: "{ secure_url, bytes, duration }"
    App->>App: "Normalize image URLs -> /image/upload/f_auto,q_auto/"
    App->>API: "POST /dms/:threadId/messages { type: 'file'|'voice', attachments }"
    API->>Sock: "Emit dm:message to dm:threadId + notification:new to user:calleeId"
    Sock-->>Callee: "Instant message bubble + notification"

    Note over Caller,Callee: "Step 2: Live DM WebRTC Call"
    Caller->>Sock: "dm:call-invite { threadId, targetUserId, callId, mode }"
    Sock-->>Callee: "Global incoming call ring alert"
    Callee->>Sock: "dm:call-accept { threadId, callId, mode }"
    Sock-->>Caller: "Launch DMCallModal / Chrome Custom Tab (/dm-call/:threadId)"
    Caller<<->>Callee: "WebRTC SDP Offer/Answer + ICE via Socket.IO -> Direct Audio/Video"
```

---

## 4. Database Design & Schema Architecture

PrepSync uses **MongoDB** (12 Mongoose models) with strategic **compound indexes**, **sparse unique indexes**, and **TTL expiration indexes**, complemented by **Redis** for lightweight caching.

### 4.1 Entity-Relationship Diagram (ER Diagram)

```mermaid
erDiagram
    USER {
        ObjectId _id PK
        string email UK
        string prepId UK "Discord-style handle#tag"
        string passwordHash
        string googleId
        string name
        string avatarUrl
        string goal "placement | switch | practice"
        string[] targetDomains
        number weeklyGoal
        number streak
        object readinessIndex "overall + 5 domains"
        object[] refreshTokens "Embedded tokenHash + device"
        ObjectId[] followers FK
        ObjectId[] following FK
    }

    AUTH_TOKEN {
        ObjectId _id PK
        ObjectId userId FK
        string tokenHash
        string purpose "email_verification | password_reset | magic_login"
        date expiresAt "TTL index expireAfterSeconds: 0"
        date usedAt
    }

    SESSION {
        ObjectId _id PK
        ObjectId userId FK
        ObjectId peerId FK
        string type "ai | peer"
        string domain
        string difficulty
        number durationMinutes
        string status "active | completed | abandoned"
        number peerRating
        object[] transcript
        object evaluationReport "overallScore + 6 dims"
        object summary
        date startedAt
    }

    ROOM {
        ObjectId _id PK
        string inviteCode UK "6-char uppercase"
        ObjectId createdBy FK
        ObjectId sessionId FK
        string status "waiting | active | ended"
        object[] participants
        string code
        string codeLanguage
        string whiteboardState
        date endedAt "TTL 24h when status=ended"
    }

    DM_THREAD {
        ObjectId _id PK
        ObjectId[] participants FK "Exactly 2 users"
        date lastMessageAt
        string lastMessagePreview
    }

    DM_MESSAGE {
        ObjectId _id PK
        ObjectId threadId FK
        ObjectId senderId FK
        string type "text | file | voice | system"
        string content
        object[] attachments "image|video|audio|document|pdf|voice"
        object[] reactions
        ObjectId[] readBy FK
        object replyTo
    }

    GROUP_MESSAGE {
        ObjectId _id PK
        string groupId "dsa|system-design|backend|conceptual|behavioural"
        ObjectId userId FK
        string type "text | file | poll | system | voice"
        string content
        object[] attachments
        object poll
        object replyTo
    }

    COMMUNITY {
        ObjectId _id PK
        string name UK
        string category
        string[] tags
        string[] rules
        number postsCount
        ObjectId creator FK
        ObjectId[] members FK
        date lastActivityAt
    }

    POST {
        ObjectId _id PK
        ObjectId author FK
        ObjectId community FK
        ObjectId quotedPost FK
        string postType "text | media | poll | code"
        string content
        string[] hashtags
        object[] attachments
        object codeSnippet
        object poll
        ObjectId[] likes FK
        ObjectId[] reposts FK
        ObjectId[] bookmarks FK
        number commentsCount
        number impressions
    }

    VIDEO {
        ObjectId _id PK
        ObjectId author FK
        string title
        string url
        string thumbnailUrl
        string duration
        string category
        object[] chapters
        number views
        ObjectId[] likes FK
        ObjectId[] dislikes FK
        ObjectId[] savedBy FK
        number commentsCount
    }

    LIVE_STREAM {
        ObjectId _id PK
        ObjectId host FK
        string roomName UK "LiveKit room"
        string title
        string status "live | ended"
        number viewers
        number peakViewers
        string category
        string pinnedMessage
    }

    COMMENT {
        ObjectId _id PK
        ObjectId author FK
        ObjectId post FK
        ObjectId video FK
        ObjectId parentComment FK
        string content
        ObjectId[] likes FK
    }

    NOTIFICATION {
        ObjectId _id PK
        ObjectId userId FK
        string type "dm | reply | mention | info"
        string title
        string body
        string link
        boolean read
    }

    USER ||--o{ AUTH_TOKEN : "owns"
    USER ||--o{ SESSION : "practices"
    USER ||--o{ ROOM : "creates"
    ROOM ||--o| SESSION : "tracks"
    USER }o--o{ USER : "followers / following"
    USER }o--o{ DM_THREAD : "participates (2)"
    DM_THREAD ||--o{ DM_MESSAGE : "contains"
    USER ||--o{ DM_MESSAGE : "sends"
    USER ||--o{ GROUP_MESSAGE : "posts in domain"
    USER ||--o{ COMMUNITY : "creates"
    USER }o--o{ COMMUNITY : "joins"
    COMMUNITY ||--o{ POST : "hosts"
    USER ||--o{ POST : "authors"
    POST ||--o{ POST : "quotes"
    USER ||--o{ VIDEO : "uploads"
    USER ||--o{ LIVE_STREAM : "broadcasts"
    POST ||--o{ COMMENT : "receives"
    VIDEO ||--o{ COMMENT : "receives"
    COMMENT ||--o{ COMMENT : "nested replies"
    USER ||--o{ NOTIFICATION : "receives"
```

---

### 4.2 Indexing & Data Integrity Strategy

| Collection | Key Indexes | Purpose & Query Pattern |
|---|---|---|
| `users` | `email` (unique), `prepId` (unique, sparse), `googleId` (sparse) | Fast login, Discord-style `#tag` lookup (`searchUsers`), OAuth lookup; `followers`/`following` updated atomically via `$addToSet`/`$pull`. |
| `authtokens` | `userId + purpose`, `expiresAt` (`TTL expireAfterSeconds: 0`) | Automatic MongoDB purge of expired OTPs, magic links, and password reset tokens. |
| `sessions` | `userId + startedAt (-1)`, `userId + domain` | O(log N) paginated session history, 365-day/14-week activity heatmap aggregation, and domain filtering. |
| `rooms` | `inviteCode` (unique), `endedAt` (`TTL 86400s`, partial `status: 'ended'`) | Instant room lookup by 6-char code and automatic cleanup 24h after completion. |
| `dmthreads` | `participants (1)`, `lastMessageAt (-1)` | Sorted conversation inbox lookup by `$all: [userA, userB]`. |
| `dmmessages` | `threadId + createdAt (-1)` | Reverse-chronological paginated chat history and bulk unread updates (`readBy`). |
| `groupmessages` | `groupId + createdAt (-1)` | Fast message & poll pagination per domain study group. |
| `posts` | `author`, `community`, `hashtags`, `category` | Multi-mode feed ranking (`For You`, `Following`, `Top`, `Bookmarks`), hashtag search, and per-club timelines. |
| `comments` | `post`, `video`, `parentComment`, `author` | Threaded 2-level nested comments on feed posts and watch videos. |
| `videos` | `author`, `category` | Catalog filtering, `recommended` sidebar queries, and Watch Later / Subscriptions views. |
| `livestreams` | `roomName` (unique), `host`, `status`, `category` | Active LiveKit room directory (`status: 'live'`) and historical broadcast archive. |
| `notifications` | `userId`, `read` | Unread badge counts and instant Socket.IO `notification:new` delivery. |

---

## 5. Web Performance & Frontend Optimization Architecture

```mermaid
flowchart LR
    Hover["User Hovers / Focuses NavLink (or Browser Idle)"] --> PrefetchJS["1. Load Route JS Chunk (memoized routes.ts)"]
    Hover --> PrefetchData["2. Pre-Warm TanStack Query Cache"]
    Click["User Clicks Route"] --> Layout["Persistent AppLayout / CommunityLayout (Sidebar + Socket Stay Mounted)"]
    Layout --> Suspense["Layout-Scoped Suspense (fallback=null -> 0 Spinner Flash)"]
    Suspense --> Render["Page Reads queryClient.getQueryData() -> Frame-1 Instant Render"]
    Render --> Revalidate["Background Revalidation Updates Cache Quietly"]
```

- **Vendor Chunk Isolation (`vite.config.ts`):** `manualChunks(id)` splits `vendor-react`, `vendor-query`, `vendor-socket`, `vendor-livekit`, and `vendor-monaco` so heavy SDKs (Monaco ~2.6 MB, LiveKit ~514 KB) never block normal workspace/community navigation.
- **Subcomponent Splitting:** `PeerRoomPage` lazy-loads `CodeEditor`, `Whiteboard`, and `VideoCall`; `DomainGroupsPage` lazy-loads `StudyLounge` and `GroupCall`.
- **Media Optimization:** Non-blocking Google Fonts in `index.html`, `loading="lazy" decoding="async"` across feed/video/avatar images, and Cloudinary `/image/upload/f_auto,q_auto/` delivery.

---

## 6. Security & Scaling Considerations

### Current Production Safeguards
1. **Transport & HTTP Hardening:** `helmet()`, strict `corsOriginChecker` (validating `CLIENT_URL`, `MOBILE_ALLOWED_ORIGINS`, and dev LAN origins), and `express.json({ limit: '10mb' })`.
2. **Abuse Protection:** Dedicated `express-rate-limit` policies for authentication routes (`authLimiter`), mutation routes (`writeLimiter`), and LLM routes (`aiLimiter`), plus account lockouts on repeated failed logins.
3. **Zero-Trust File Uploads:** Express never handles large raw binary streams; it issues cryptographic 1-time Cloudinary signatures scoped by folder/timestamp after JWT verification.

### Horizontal Scaling Path (Next Evolution)
- **Socket.IO Cluster:** Attach `@socket.io/redis-adapter` using the existing `ioredis` connection to fan out room/DM/whiteboard/CRDT events across multiple API pods behind a sticky load balancer.
- **Async Worker Offloading:** Move Groq post-session evaluation (`evaluateSession`) and `peerPercentile` cron aggregations onto a Redis-backed worker queue (e.g., BullMQ) for multi-instance execution without duplicate job runs.
