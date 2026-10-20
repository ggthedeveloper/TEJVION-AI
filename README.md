# TEJVION — Personal AI Assistant

> **Phase 8: User Acceptance, Real-World Validation & Controlled Release**  
> A friendly, privacy-first personal AI assistant inspired by the calm, capable feel of JARVIS/Vision.

---

## 1. Project Overview & Phase Status

TEJVION is constructed one phase at a time under a strict, evidence-based phase-gate discipline.

### What Phase 8 Implements & Validates
- **User Acceptance & Controlled Release Validation:** Complete 11-point acceptance checklist covering startup, health reporting, truthful errors, opt-in voice, permission denial safety, memory consent/sanitization, productivity lifecycles, truthful integrations, bounded automations, sandboxed file assistant with descriptor-level protection, accessible UI states, and clean shutdown.
- **Production Build Preview Proxy:** Added Vite preview configuration in `client/vite.config.ts` matching the dev server proxy to forward `/api` requests to `http://127.0.0.1:3001` and added preview origins (`http://127.0.0.1:4173` and `http://localhost:4173`) to backend CORS allowed origins.
- **Express Hardening & Security Headers:** Disables Express server fingerprinting (`app.disable("x-powered-by")`) and enforces strict defense-in-depth headers (`Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; sandbox; base-uri 'none';`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `X-Permitted-Cross-Domain-Policies: none`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`).
- **File Assistant File-Type & Sandbox Hardening:** File assistant explicitly rejects hidden dotfiles (`.env`, `.bashrc`) fail-closed (`SECURITY_VIOLATION`), rejects symlinks during status checks via `lstatSync`, uses atomic `O_NOFOLLOW` descriptor-level file reading via `openSandboxedFileForRead`, confines document reads to safe plain-text and Markdown extensions (`.txt`, `.md`, `.markdown`, `.json`, `.csv`, `.log`, `.text`), enforces a 64 KB size cap, and tags all outputs with `isUntrustedData: true`.
- **MemoryStore Transactional Atomic Persistence:** Aligns the memory store with the transactional persistence model proven in productivity: candidate states are written to temporary `.tmp` files and atomically swapped (`renameSync`). Failed writes or renames clean up temporary files safely, preserve valid disk storage, keep in-memory state unmodified, and surface sanitized HTTP 500 `PERSISTENCE_ERROR` responses without leaking paths.
- **Fail-Closed Integration Endpoints:** `POST /api/integrations/:id/disconnect` and `POST /api/integrations/:id/reconnect` strictly verify integration existence and return HTTP 404 `INTEGRATION_NOT_FOUND` for non-existent IDs.
- **Automations API Input Validation & Semantic Status Codes:** Validates `executionId` strings against control characters and length constraints; returns HTTP 404 `AUTOMATION_NOT_FOUND` when executing non-existent templates.
- **Preserved Foundations & Prior Phases:** All Phase 1 foundation controls, Phase 2 voice features (4 MCU profiles), Phase 3 safe tool confirmation gates, Phase 4 opt-in memory, Phase 5 productivity workspaces, Phase 6 Integration Center, and Phase 7 security hardening remain 100% operational.
- **Automated Verification Harness:** 21 test files with 254 unit, component, API, security boundary, and adversarial verification tests passing with 0 errors.

### What Is Explicitly NOT Implemented (Deferred to Future Work)
- ❌ No live external OAuth or network adapters for web search, weather, calendar, or email providers (unimplemented providers truthfully remain `setup_required` or `not_connected`).
- ❌ No autonomous recursion, hidden loops, or background cron daemons.
- ❌ No cloud memory, remote databases, telemetry, or external tracking SDKs.
- ❌ No arbitrary shell execution, generated-code execution, or OS/device control.

---

## 2. Prerequisites & Runtime Recommendation

- **Node.js:** Node.js 22 LTS is recommended (an `.nvmrc` specifying `22` is included). Compatible with Node.js `>=20.0.0` (tested on Node.js `v25.6.1`).
- **Package Manager:** `npm` (version `11.9.0` or higher).
- **Supported Browsers for Voice:**  
  - **Speech Recognition:** Google Chrome, Microsoft Edge, Safari (with `webkitSpeechRecognition`), and Chromium-based browsers.  
  - **Speech Synthesis:** Google Chrome, Microsoft Edge, Safari, Mozilla Firefox.  
  - *Fallback:* In browsers lacking Web Speech recognition, voice controls are disabled with an informative alert while manual text composition remains fully functional.

---

## 3. Installation

Clone or open the repository root:
```bash
cd /Users/gg/Desktop/TEJVION
```

Install all workspace dependencies:
```bash
npm install
```
This generates the root `package-lock.json` and links workspaces (`@tejvion/shared`, `@tejvion/server`, `@tejvion/client`).

---

## 4. Environment Configuration

Phase 2 requires **zero external API keys, tokens, or third-party speech credentials**.

A template `.env.example` is provided:
```bash
cp .env.example .env
```

Default configuration values:
```env
# Server Network Configuration
PORT=3001
HOST=127.0.0.1
NODE_ENV=development

# Allowed Client Origin for Local Development CORS
CLIENT_ORIGIN=http://127.0.0.1:5173
```

> **Security Rule:** Real secret keys must NEVER be added to client code, `.env.example`, or committed to version control. The client bundle does not bundle or read `.env`, and server variables never use the client-exposed `VITE_*` prefix.

---

## 5. Development & Verification Commands

All core scripts are configured at the repository root:

| Command | Purpose | Tools Used |
| :--- | :--- | :--- |
| `npm run type-check` | Performs strict TypeScript type checks across all packages and tests with zero emit | `tsc --noEmit` |
| `npm run lint` | Runs static code analysis and linting against project files | `eslint` (v9 flat config) |
| `npm run test` | Executes automated test suites (voice component, backend contracts, CORS, error logging, secret boundary) | `vitest` |
| `npm run build` | Builds shared packages, compiles backend to `server/dist/`, and bundles frontend to `client/dist/` | `tsc`, `vite build` |
| `npm run dev` | Concurrently starts the backend API server and frontend Vite development server | `concurrently`, `tsx`, `vite` |
| `npm run start` | Starts the compiled production backend server | `node server/dist/index.js` |

---

## 6. Architecture & Security Safeguards

```
TEJVION/
├── client/                     # Frontend Application
│   ├── src/
│   │   ├── components/
│   │   │   ├── VoicePanel.tsx  # Click-to-speak, editable transcript, TTS controls & settings
│   │   │   ├── PermissionCenter.tsx # Phase 3: Action approval gate, tools registry & history
│   │   │   ├── MemoryPanel.tsx # Phase 4: Opt-in memory toggle, CRUD inspection & clear-all
│   │   │   ├── ProductivityHub.tsx # Phase 5: Tasks, Notes, Daily Planning & Reminders
│   │   │   └── IntegrationCenter.tsx # Phase 6: Connection Center & Safe Automation Workflows
│   │   ├── voice/
│   │   │   ├── types.ts        # Voice states, languages, MCU profile definitions
│   │   │   ├── speechRecognition.ts # Web Speech Recognition adapter with safe error mapping
│   │   │   └── speechSynthesis.ts   # Web Speech Synthesis adapter with heuristic voice matching
│   │   ├── App.tsx             # Calm assistant shell, voice, memory & productivity controls
│   │   ├── api.ts              # Type-safe API client (health, tools, memory, productivity, integrations)
│   │   ├── main.tsx            # React root mount
│   │   └── index.css           # Accessible styling, dark theme, reduced-motion
│   ├── index.html              # HTML entry point
│   ├── vite.config.ts          # Vite build config with /api proxy
│   └── tsconfig.json
├── server/                     # Backend Process (Isolated API Boundary)
│   ├── src/
│   │   ├── app.ts              # Express app, security headers, CORS 403 rejection, GET /api/health
│   │   ├── config.ts           # Safe env loading with fallback defaults
│   │   ├── index.ts            # Server entry point & graceful shutdown
│   │   ├── integrations/
│   │   │   ├── manager.ts      # Truthful integration status & local disconnect overrides
│   │   │   └── automations.ts  # Bounded workflow engine, dry-run preview & execution
│   │   ├── memory/
│   │   │   ├── sanitizer.ts    # Regex filter for credentials, PII, GPS, and health data
│   │   │   └── store.ts        # Atomic local file memory store with fail-closed recovery
│   │   ├── productivity/
│   │   │   ├── sanitizer.ts    # Validation for tasks, notes, plans, and reminders
│   │   │   └── store.ts        # Atomic local file productivity store with corrupt recovery
│   │   ├── routes/
│   │   │   ├── automations.ts   # REST endpoints for automation templates, preview, execute, cancel
│   │   │   ├── integrations.ts  # REST endpoints for integration status, test, disconnect, reconnect
│   │   │   ├── memory.ts        # REST endpoints for memory status, CRUD, and personalization
│   │   │   ├── productivity.ts  # REST endpoints for tasks, notes, planning, and reminders
│   │   │   └── tools.ts         # REST endpoints for tool execution, confirmation, and permissions
│   │   └── tools/
│   │       ├── registry.ts     # Allowlist tool registry, sandboxed file assistant & schema checks
│   │       ├── permissions.ts  # Session permission manager with instant revocation
│   │       ├── canonical.ts    # Deterministic canonical JSON serializer & SHA-256 hash generator
│   │       ├── actions.ts      # Pending action manager with hash validation & expiry
│   │       ├── history.ts      # Action audit history manager with credential redaction
│   │       └── executor.ts     # Central execution engine with timeout & untrusted data wrapping
│   └── tsconfig.json
├── shared/                     # Shared TypeScript Schemas & Types
│   ├── src/
│   │   ├── types.ts            # HealthResponse & ErrorResponse
│   │   ├── tools.ts            # Phase 3 ToolDefinition, PendingAction, and Permission types
│   │   ├── memory.ts           # Phase 4 MemoryItem, MemoryCategory, and State types
│   │   ├── productivity.ts     # Phase 5 Task, Note, PlanEntry, and Reminder types
│   │   ├── integrations.ts     # Phase 6 IntegrationInfo, AutomationTemplate & Step types
│   │   └── index.ts
│   └── tsconfig.json
├── tests/                      # Automated Verification Test Suite
│   ├── client/
│   │   ├── App.test.tsx        # React UI render, accessibility, and mock API tests
│   │   ├── VoicePanel.test.tsx # 24 voice input, profile selection, preview, and privacy tests
│   │   ├── PermissionCenter.test.tsx # 7 permission center, confirmation, and history tests
│   │   ├── MemoryPanel.test.tsx # 5 memory UI toggle, CRUD, and clear-all confirmation tests
│   │   ├── ProductivityHub.test.tsx # 7 productivity tabs, tasks, notes, reminders tests
│   │   ├── IntegrationCenter.test.tsx # 5 connection cards, dry-run preview, and confirmation tests
│   │   └── speechSynthesis.test.ts # 8 voice matching matrix, heuristics, and fallback tests
│   ├── server/
│   │   ├── health.test.ts      # HTTP 200 health endpoint contract tests
│   │   ├── config.test.ts      # Configuration loading and secret exclusion tests
│   │   ├── startup.test.ts     # Live socket binding and clean shutdown tests
│   │   ├── cors.test.ts        # Intentional CORS rejection (403) & origin enforcement tests
│   │   ├── error-handling.test.ts # Safe error logging & sentinel leak prevention tests
│   │   ├── tools.test.ts       # 16 tool execution, permission gate, hash, and anti-injection tests
│   │   ├── memory.test.ts      # 29 memory lifecycle, opt-in, validation, sanitizer, and atomic store tests
│   │   ├── productivity.test.ts # 27 tasks, notes, plans, reminders, persistence, and boundary tests
│   │   ├── integrations.test.ts # 17 truthful status, sandbox confinement, and automation tests
│   │   ├── adversarial-verification.test.ts # 13 adversarial attacks, replay, and race tests
│   │   ├── security-hardening.test.ts # 29 security boundary, sandbox, and rate limit tests
│   │   └── phase7-verification.test.ts # 14 Phase 7 hardening, headers, dotfiles, and persistence tests
│   ├── security/
│   │   └── secret-boundary.test.ts # Static analysis, VITE_* prefix tests, and build sentinel scans
│   └── setup.ts                # Test environment setup
├── .env.example                # Safe environment template (no credentials)
├── .gitignore                  # Excludes node_modules, build outputs, and secrets
├── .nvmrc                      # Node.js 22 LTS recommendation
├── eslint.config.mjs           # ESLint 9 configuration
├── package.json                # Root package manifest & npm workspaces
├── tsconfig.json               # Root TypeScript configuration
└── vitest.config.ts            # Vitest runner configuration
```

### Security & Privacy Safeguards
1. **Local-First Isolated Storage:** Tasks, notes, plans, and reminders persist in `server/data/productivity.json` using atomic temporary file write and rename operations (`.tmp` -> `renameSync`). Corrupted files fail closed without crashing.
2. **Strict Store Isolation:** Productivity data is completely separated from the Phase 4 memory store (`server/data/memories.json`) and Phase 3 action history. Tasks and notes never silently become personalization memories.
3. **Inert Data & Untrusted Content Defense:** Task, note, plan, and reminder text is treated strictly as inert plain text, never executed as commands, and cannot alter tool permissions or bypass confirmation.
4. **Transparent Reminder Lifecycle & Explicit Notifications:** Reminders fire in-app while TEJVION is active. Browser system notifications are optional and requested only upon deliberate user button click; no hidden background OS services or daemons exist.
5. **Opt-in Memory System:** Personalization memory is disabled by default on initial installation and requires explicit user confirmation to save items.
6. **Server-Side Authorization & Allowlist Registry:** Only pre-registered tools can execute. The server validates parameters against strict schemas, checks permission levels, and strictly blocks unknown tools.
7. **Action Confirmation Gate for Consequential Operations:** High-risk actions cannot execute without individual confirmation bound to a canonical SHA-256 hash.
8. **Point-of-Use Microphone Access & Local Voice Processing:** Voice input is opt-in, non-continuous, and never accesses the microphone in the background.
9. **No Secret or Credential Leaks:** Loggers, history stores, memory error handlers, and client bundles never contain secret keys, auth tokens, or passwords.
10. **Deliberate CORS Rejection:** Disallowed origins are rejected with HTTP 403 Forbidden.


---

## 7. Known Limitations & Fallbacks

- **Single-User Local Prototype:** TEJVION does not currently implement multi-user account isolation. Permission state is session-scoped to the local process, and memory storage is local to the server.
- **No Disk Encryption at Rest:** The local JSON store at `server/data/memories.json` relies on local operating system filesystem access controls; file-level encryption at rest is not implemented.
- **Unconfigured Integrations:** Web Search, Weather, Calendar, Email, and File Assistant default to `not_connected` or `setup_required` until real credentials and provider integrations are explicitly configured.
- **Sandboxed File Access Only:** The file assistant is restricted to explicitly selected files in a permitted directory; arbitrary filesystem browsing and path traversal (`../`) are strictly blocked.
- **Browser-Dependent Voice:** Voice recognition and synthesis depend on the user's host OS and browser engines. MCU profiles are archetypal calibrations, not cloned actor voices.
- **Hinglish Best-Effort Mode:** Hinglish utilizes the `en-IN` recognition locale; recognition depends on browser acoustic model support for code-switching and is clearly labeled as experimental.
- **Text Fallback:** In browsers where the Web Speech API is absent (or when microphone permission is denied), voice controls are gracefully disabled and manual text composition remains fully functional.
