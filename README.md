# TEJVION AI — Futuristic Personal Assistant & Holographic Command Deck

[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-18.3-61dafb.svg)](https://react.dev/)
[![Node.js](https://img.shields.io/badge/Node.js-22%20LTS-green.svg)](https://nodejs.org/)
[![Vite](https://img.shields.io/badge/Vite-6.1-646cff.svg)](https://vitejs.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

A privacy-first, next-generation personal AI assistant and holographic command center inspired by J.A.R.V.I.S. and Vision. TEJVION combines natural voice synthesis, hand-gesture tracking, a reactive holographic HUD, a local productivity engine, and the **OpenJarvis Security Shield** with zero-telemetry local storage.

![TEJVION AI Holographic Command Deck](Tejvion%20AI%20Futuristic%20Control%20Center.png)

---

## Key Features

### 1. Futuristic Holographic Command Deck & Arc Reactor Core
- **Interactive Holographic Globe:** Three-dimensional visual canvas with planetary rotation, orbital rings, and dynamic targeting reticles.
- **Arc Reactor Visualizer:** Pulsing multi-ring reactor core that animates dynamically when listening, thinking, or speaking.
- **Cinematic Audio Feedback:** High-fidelity sci-fi audio effects for UI interactions, system startup, and voice confirmations.
- **Live System Telemetry:** Real-time monitoring of Node version, platform, memory RSS, system uptime, and security defense status.
- **Responsive Layout:** Adaptive HUD engineered for wide monitors, laptops, tablets, and mobile screens.

### 2. Natural MCU Voice Engine
- **Voice Personas:** Calibrated speech synthesis profiles inspired by classic AI personalities:
  - **J.A.R.V.I.S.:** Calm, respectful, refined British tone.
  - **F.R.I.D.A.Y.:** Crisp, efficient tactical Irish assistant.
  - **Ultron:** Resonant, robotic, mechanical synthesis.
  - **Vision:** Philosophical, steady, measured timbre.
  - **Hinglish Best-Effort:** Multilingual recognition and colloquial assistance.
- **Opt-in & Controlled Voice:** Microphone activation is strictly point-of-use (`Click to Speak`). Transcripts are editable before submission; no continuous listening or hidden background recordings.
- **Wake Call & Greeting:** Responds to calls to "Tej" and addresses the user respectfully (`Sir`, `Gaurav`, `Bro`, `Bhai`).

### 3. Interactive Hand Gesture Tracker
- **Camera-Driven Computer Vision:** Canvas-based landmark tracking for real-time hand gesture recognition.
- **Hands-Free Controls:** Supports wave, pinch, palm stop, and pointing gestures to trigger UI actions, dismiss notifications, or pause audio.

### 4. OpenJarvis Security Shield & Confirmation Gates
- **Allowlist Tool Registry:** Strict schema validation on all executable actions; arbitrary system or shell execution is prohibited.
- **Deterministic Action Confirmation:** Consequential or mutating operations require explicit user approval verified by a canonical SHA-256 hash.
- **Session-Scoped Permissions:** Granular permissions (`no_access`, `one_time`, `session`, `always_confirm`) with immediate one-click revocation.
- **Immutable Audit Log:** Tamper-evident execution history with automatic redaction of sensitive credentials and tokens.
- **Socket-Level Rate Limiting:** Kernel socket IP tracking with in-memory sliding window counters, immune to spoofed `X-Forwarded-For` headers.

### 5. Local Productivity Hub
- **Task Management:** Title sanitization, priority levels (`low`, `medium`, `high`), status filters (`all`, `open`, `completed`), and tag indexing.
- **Plain-Text Notes:** Fast full-text search, character boundaries, and anti-injection protection.
- **Daily Calendar Planner:** Strict ISO calendar date verification (handling leap years and valid month limits) linked to scheduled tasks.
- **Smart Reminders:** Authoritative server-clock validation, snooze policies, and strict ISO 8601 extended timestamp handling (`-12:00` to `+14:00` offset verification).
- **Atomic Persistence:** Transactional candidate writes with atomic file swaps (`.tmp` -> `renameSync`) ensuring zero data corruption.

### 6. Privacy & Personalization Memory
- **Opt-in Memory Store:** Disabled by default upon initial setup; requires explicit user consent before storing personalized context.
- **PII & Secret Sanitizer:** Automatic regex filtering rejects API keys, JWTs, private keys, SSNs, credit card numbers, coordinates, and health data.
- **Transactional File Storage:** Atomic local file persistence with corrupted-state recovery.

### 7. Sandboxed Document Assistant
- **Strict Confinement:** Restricted strictly to user-selected plain-text and Markdown files (`.txt`, `.md`, `.markdown`, `.json`, `.csv`, `.log`).
- **TOCTOU & Race Protection:** Uses `O_NOFOLLOW` and `O_NONBLOCK` flags to eliminate intermediate path traversal and prevent hanging on special files (e.g. FIFOs/pipes).
- **Bounded Buffer Reads:** Strict 64 KB memory limit enforced on actual bytes read; all returned document content is explicitly marked `isUntrustedData: true`.

---

## Quickstart

### Prerequisites
- **Node.js:** Node.js 20 LTS or Node.js 22 LTS recommended (an `.nvmrc` is included).
- **npm:** npm 10 or higher.
- **Modern Browser:** Google Chrome, Microsoft Edge, Brave, or Safari for Web Speech API capabilities.

### Installation

1. Clone the repository and enter the project folder:
   ```bash
   git clone https://github.com/ggthedeveloper/TEJVION-AI.git
   cd TEJVION-AI
   ```

2. Install workspace dependencies:
   ```bash
   npm install
   ```

3. Set up local environment variables:
   ```bash
   cp .env.example .env
   ```

4. (Recommended) Set up local Ollama AI model:
   ```bash
   # Start Ollama service (if not already running)
   ollama serve

   # Pull default lightweight model
   ollama pull qwen3:4b
   ```

5. Start the development server (runs both backend API and frontend Vite dev server concurrently):
   ```bash
   npm run dev
   ```

   - **Frontend UI:** `http://127.0.0.1:5173`
   - **Backend API:** `http://127.0.0.1:3001`
   - **Health Endpoint:** `http://127.0.0.1:3001/api/health`

---

## Production Build & Preview

To compile all packages and bundle the production client:

```bash
# Build shared library, backend TypeScript, and frontend Vite bundle
npm run build

# Start the compiled backend server
npm run start

# Or preview the production client with backend proxy
npm run --workspace=client preview
```

---

## Repository Structure

```
TEJVION/
├── client/                     # React Frontend Application
│   ├── src/
│   │   ├── components/         # Holographic HUD, Arc Reactor, Voice, Gesture & Security components
│   │   ├── audio/              # High-fidelity MCU sci-fi audio synthesizers
│   │   ├── voice/              # Web Speech Recognition, MCU speech synthesis profiles & types
│   │   ├── App.tsx             # Main command deck orchestration shell
│   │   ├── api.ts              # Type-safe client for backend endpoints
│   │   └── index.css           # Futuristic holographic styling & responsive layout
│   ├── index.html              # HTML entry point with sci-fi typography
│   └── vite.config.ts          # Vite configuration with /api backend proxy
├── server/                     # Express Backend Process
│   ├── src/
│   │   ├── app.ts              # Security headers, CORS origin filtering, error handler
│   │   ├── config.ts           # Environment configuration loader with safe defaults
│   │   ├── index.ts            # Server entry point & graceful shutdown hooks
│   │   ├── middleware/         # Kernel socket rate limiter
│   │   ├── tools/              # Tool registry, permission manager, canonical JSON, sandbox opener
│   │   ├── memory/             # Opt-in memory store & credential sanitizer
│   │   ├── productivity/       # Tasks, notes, plans, reminders & strict timestamp validator
│   │   ├── integrations/       # Connection manager & bounded automation engine
│   │   └── routes/             # REST API routers (health, tools, memory, productivity, automations)
│   └── data/                   # Isolated local JSON data storage (git-ignored)
├── shared/                     # Shared TypeScript Types & Schemas
│   └── src/                    # Shared contracts for tools, memory, productivity, and API responses
├── tests/                      # Comprehensive Test Suite (37 test files, 393 tests, 100% pass)
│   ├── client/                 # React component & voice tests
│   ├── server/                 # API, security boundary, sandbox hardening & timestamp tests
│   └── security/               # Secret boundary & credential leak scans
├── .env.example                # Safe environment variable template
├── package.json                # Root package manifest & npm workspaces
├── tsconfig.json               # Root TypeScript configuration
└── vitest.config.ts            # Vitest configuration
```

---

## Verification & Quality Assurance

All features, security boundaries, and API contracts are validated by an automated test harness:

| Command | Purpose | Tool |
| :--- | :--- | :--- |
| `npm test` | Runs the full automated test suite | Vitest |
| `npm run type-check` | Verifies TypeScript types across all workspaces with zero emit | `tsc --noEmit` |
| `npm run lint` | Performs static code analysis and ESLint verification | ESLint (Flat Config) |
| `npm run build` | Compiles shared library, backend, and production client | `tsc`, Vite |
| `npm audit` | Scans dependencies for known security vulnerabilities | npm audit |

---

## Privacy & Security Principles

1. **Zero External Tracking:** No analytics SDKs, telemetry beacons, or third-party tracking scripts.
2. **Local-First Data:** Personal notes, tasks, plans, and memory items are stored exclusively on your local machine in isolated JSON stores.
3. **Point-of-Use Microphone Access:** The microphone is only accessed when you explicitly click to speak, and turns off immediately after speech input.
4. **Strict HTTP Security Headers:** Enforces Content Security Policy (`default-src 'none'`), frame-ancestor prevention, MIME type nosniff, and origin isolation.
5. **Fail-Closed Sandbox:** Document access is restricted to regular plain-text files in an authorized directory; directory traversal (`../`) and symbolic links are strictly blocked.

---

## License

This project is licensed under the [MIT License](LICENSE).
