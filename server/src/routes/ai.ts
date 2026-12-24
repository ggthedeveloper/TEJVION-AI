import { Router, type Request, type Response } from "express";
import { sensitiveEndpointLimiter } from "../middleware/rateLimiter.js";

type ChatBody = {
  provider?: "ollama" | "openai" | "gemini";
  model?: string;
  prompt?: string;
  userTitle?: string;
  persona?: string;
  apiKey?: string;
  history?: Array<{ sender: "user" | "agent"; text: string }>;
};

const router = Router();
router.use(sensitiveEndpointLimiter.middleware);

function cleanText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function sanitizeErrorMessage(msg: unknown): string {
  if (typeof msg !== "string") return "Upstream AI provider error";
  return msg
    .replace(/key_[a-zA-Z0-9_-]+/gi, "[REDACTED]")
    .replace(/AQ\.[a-zA-Z0-9_-]+/gi, "[REDACTED]")
    .replace(/sk-[a-zA-Z0-9_-]+/gi, "[REDACTED]")
    .replace(/AIzaSy[a-zA-Z0-9_-]+/gi, "[REDACTED]")
    .slice(0, 300);
}

function safeUpstreamFailure(provider: string): string {
  return `Failed to reach ${provider} provider. Please verify service connection.`;
}

export function getOllamaBaseUrl(): string {
  const raw = process.env.OLLAMA_BASE_URL?.trim() || "http://127.0.0.1:11434";
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
      return "http://127.0.0.1:11434";
    }
    return `${parsed.protocol}//${parsed.host}`;
  } catch {
    return "http://127.0.0.1:11434";
  }
}

export function getDefaultAIProvider(): "ollama" | "openai" | "gemini" {
  const envProv = (process.env.AI_PROVIDER || "").toLowerCase().trim();
  if (envProv === "openai") return "openai";
  if (envProv === "gemini") return "gemini";
  return "ollama";
}

function buildHumanSystemPrompt(userTitle: string, persona: string): string {
  const p = (persona || "jarvis").toLowerCase();
  return `You are TEJVION, speaking directly with ${userTitle} in natural, fluid conversation adopting a ${p} personality.

RULES FOR TRUE HUMAN-LIKE CONVERSATION:
1. Talk like a real, brilliant companion—never sound like a robotic AI, corporate chatbot, or scripted terminal. Never say "As an AI...", "How may I assist you today?", "I have processed your query", or "Operating at peak nominal status".
2. Keep spoken replies punchy, crisp, and natural (1 to 3 sentences max for spoken dialogue).
3. Use natural everyday speech and contractions ("I'm", "it's", "you're", "let's", "we've got", "sure thing", "sounds good").
4. Persona flavor:
   - "jarvis": Cultured, poised, sharp British wit, understated warmth, and effortless intelligence (like Paul Bettany's J.A.R.V.I.S.).
   - "friday": Upbeat, quick, bright, supportive, and friendly.
   - "edith": Casual, energetic, confident, modern, and articulate—friendly without sounding childish.
5. Address the user naturally as "${userTitle}". Respond to greetings, questions, ideas, or casual banter with real warmth and human personality.`;
}

// ---------------------------------------------------------------------------
// GET /api/ai/status — Live health & provider availability check
// ---------------------------------------------------------------------------
router.get("/status", async (req: Request, res: Response) => {
  const baseUrl = getOllamaBaseUrl();
  const configuredProvider = getDefaultAIProvider();
  const defaultModel = process.env.OLLAMA_MODEL?.trim() || "qwen3:4b";

  const secrets = (req.app.locals.aiSecrets as { openaiApiKey?: string; geminiApiKey?: string }) || {};
  const hasOpenAI = Boolean(secrets.openaiApiKey || process.env.OPENAI_API_KEY?.trim());
  const hasGemini = Boolean(secrets.geminiApiKey || process.env.GEMINI_API_KEY?.trim());

  let ollamaReachable = false;
  let ollamaVersion = "";
  let availableModels: string[] = [];

  try {
    const versionRes = await fetch(`${baseUrl}/api/version`, {
      signal: AbortSignal.timeout(1800),
    });
    if (versionRes.ok) {
      const vData = (await versionRes.json().catch(() => ({}))) as { version?: string };
      ollamaReachable = true;
      ollamaVersion = vData?.version || "active";

      const tagsRes = await fetch(`${baseUrl}/api/tags`, {
        signal: AbortSignal.timeout(1800),
      });
      if (tagsRes.ok) {
        const tData = (await tagsRes.json().catch(() => ({}))) as { models?: Array<{ name: string }> };
        if (Array.isArray(tData?.models)) {
          availableModels = tData.models.map((m) => m.name);
        }
      }
    }
  } catch {
    ollamaReachable = false;
  }

  const activeModel = availableModels.includes(defaultModel)
    ? defaultModel
    : availableModels[0] || defaultModel;

  res.json({
    provider: configuredProvider,
    status: ollamaReachable ? "connected" : "disconnected",
    reachable: ollamaReachable,
    baseUrl,
    activeModel,
    availableModels,
    version: ollamaVersion,
    isConfigured: ollamaReachable || hasOpenAI || hasGemini,
    cloudProviders: {
      openai: hasOpenAI,
      gemini: hasGemini,
    },
    setupInstructions: ollamaReachable
      ? null
      : {
          install: "brew install ollama",
          start: "ollama serve",
          pull: `ollama pull ${defaultModel}`,
        },
  });
});

// ---------------------------------------------------------------------------
// GET /api/ai/models — List of actually installed Ollama models
// ---------------------------------------------------------------------------
router.get("/models", async (_req: Request, res: Response) => {
  const baseUrl = getOllamaBaseUrl();
  try {
    const tagsRes = await fetch(`${baseUrl}/api/tags`, {
      signal: AbortSignal.timeout(2000),
    });
    if (!tagsRes.ok) {
      res.status(502).json({ error: "Failed to query local Ollama models", models: [] });
      return;
    }
    const data = (await tagsRes.json().catch(() => ({}))) as { models?: Array<{ name: string; size?: number }> };
    const models = Array.isArray(data?.models) ? data.models.map((m) => m.name) : [];
    res.json({
      models,
      activeModel: process.env.OLLAMA_MODEL?.trim() || models[0] || "qwen3:4b",
    });
  } catch {
    res.status(503).json({
      error: "Ollama service unreachable",
      models: [],
      message: safeUpstreamFailure("Ollama"),
    });
  }
});

// ---------------------------------------------------------------------------
// POST /api/ai/chat — Non-streaming multi-turn chat
// ---------------------------------------------------------------------------
router.post("/chat", async (req: Request<unknown, unknown, ChatBody>, res: Response) => {
  const defaultProvider = getDefaultAIProvider();
  const provider = req.body?.provider || defaultProvider;
  const prompt = cleanText(req.body?.prompt, 4000);

  if (!prompt) {
    res.status(400).json({ error: "prompt is required", code: "INVALID_AI_REQUEST" });
    return;
  }

  const secrets = (req.app.locals.aiSecrets as { openaiApiKey?: string; geminiApiKey?: string }) || {};
  const openaiKey = secrets.openaiApiKey || process.env.OPENAI_API_KEY?.trim() || cleanText(req.body?.apiKey, 200);
  const geminiKey = secrets.geminiApiKey || process.env.GEMINI_API_KEY?.trim() || cleanText(req.body?.apiKey, 200);
  const userTitle = cleanText(req.body?.userTitle, 32) || "Gaurav";
  const persona = cleanText(req.body?.persona, 32) || "jarvis";
  const model = cleanText(req.body?.model, 80);
  const history = Array.isArray(req.body?.history)
    ? req.body.history.slice(-8).map((turn) => ({
        role: turn.sender === "agent" ? "assistant" : "user",
        content: cleanText(turn.text, 2000),
      }))
    : [];

  const system = buildHumanSystemPrompt(userTitle, persona);

  try {
    // 1. Ollama (Default Local Engine)
    if (provider === "ollama") {
      const baseUrl = getOllamaBaseUrl();
      const targetModel = model || process.env.OLLAMA_MODEL?.trim() || "qwen3:4b";

      const messages = [
        { role: "system", content: system },
        ...history,
        { role: "user", content: prompt },
      ];

      const upstream = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: targetModel,
          messages,
          stream: false,
          options: {
            temperature: 0.7,
            num_predict: 350,
          },
        }),
        signal: AbortSignal.timeout(45000),
      });

      if (!upstream.ok) {
        const errData = await upstream.json().catch(() => ({}));
        res.status(502).json({
          error: sanitizeErrorMessage(errData?.error) || `Ollama request failed with status ${upstream.status}`,
          code: "AI_UPSTREAM_ERROR",
        });
        return;
      }

      const data = (await upstream.json().catch(() => ({}))) as {
        message?: { content?: string; thinking?: string };
      };
      let text = data?.message?.content?.trim();
      if (!text && data?.message?.thinking) {
        text = data.message.thinking.trim();
      }

      if (!text) {
        res.status(502).json({ error: "Empty response from Ollama model", code: "EMPTY_AI_RESPONSE" });
        return;
      }

      res.json({ text, provider: "ollama", model: targetModel });
      return;
    }

    // 2. OpenAI Cloud Provider
    if (provider === "openai") {
      if (!openaiKey) {
        res.status(503).json({ error: "OpenAI is not configured on the server", code: "AI_NOT_CONFIGURED" });
        return;
      }
      const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
        body: JSON.stringify({
          model: model || "gpt-4o-mini",
          messages: [{ role: "system", content: system }, ...history, { role: "user", content: prompt }],
          temperature: 0.75,
          max_tokens: 300,
        }),
        signal: AbortSignal.timeout(30000),
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        res.status(502).json({
          error: sanitizeErrorMessage(data?.error?.message) || "OpenAI request failed",
          code: "AI_UPSTREAM_ERROR",
        });
        return;
      }
      const text = data?.choices?.[0]?.message?.content?.trim();
      if (!text) throw new Error("Empty OpenAI response");
      res.json({ text, provider: "openai", model: model || "gpt-4o-mini" });
      return;
    }

    // 3. Gemini Cloud Provider
    if (provider === "gemini") {
      if (!geminiKey) {
        res.status(503).json({ error: "Gemini is not configured on the server", code: "AI_NOT_CONFIGURED" });
        return;
      }

      const targetModel = model === "gemini-3.5-flash-lite" ? model : "gemini-3.5-flash-lite";
      const geminiContents = [
        ...history.map((turn) => ({
          role: turn.role === "assistant" ? "model" : "user",
          parts: [{ text: turn.content }],
        })),
        { role: "user", parts: [{ text: prompt }] },
      ];

      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: geminiContents,
            generationConfig: {
              temperature: 0.75,
              maxOutputTokens: 300,
            },
          }),
          signal: AbortSignal.timeout(30000),
        }
      );
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        res.status(502).json({
          error: sanitizeErrorMessage(data?.error?.message) || "Gemini request failed",
          code: "AI_UPSTREAM_ERROR",
        });
        return;
      }
      const text = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!text) throw new Error("Empty Gemini response");
      res.json({ text, provider: "gemini", model: targetModel });
      return;
    }

    res.status(400).json({ error: `Unsupported provider: ${provider}`, code: "INVALID_AI_PROVIDER" });
  } catch (err) {
    const isConnErr = err instanceof Error && (err.name === "AbortError" || err.message.includes("fetch"));
    res.status(502).json({
      error: isConnErr
        ? `Failed to reach ${provider} provider. Please verify service connection.`
        : "AI provider unavailable",
      code: "AI_UPSTREAM_ERROR",
    });
  }
});

// ---------------------------------------------------------------------------
// POST /api/ai/chat/stream — Real-time Server-Sent Events (SSE) streaming chat
// ---------------------------------------------------------------------------
router.post("/chat/stream", async (req: Request<unknown, unknown, ChatBody>, res: Response) => {
  const defaultProvider = getDefaultAIProvider();
  const provider = req.body?.provider || defaultProvider;
  const prompt = cleanText(req.body?.prompt, 4000);

  if (!prompt) {
    res.status(400).json({ error: "prompt is required", code: "INVALID_AI_REQUEST" });
    return;
  }

  if (provider !== "ollama" && provider !== "openai" && provider !== "gemini") {
    res.status(400).json({
      error: `Streaming is not supported for provider '${provider}'.`,
      code: "INVALID_AI_PROVIDER",
    });
    return;
  }

  // Set SSE Headers
  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });

  const sendEvent = (event: string, data: Record<string, unknown>) => {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const userTitle = cleanText(req.body?.userTitle, 32) || "Gaurav";
  const persona = cleanText(req.body?.persona, 32) || "jarvis";
  const model = cleanText(req.body?.model, 80);
  const history = Array.isArray(req.body?.history)
    ? req.body.history.slice(-8).map((turn) => ({
        role: turn.sender === "agent" ? "assistant" : "user",
        content: cleanText(turn.text, 2000),
      }))
    : [];

  const system = buildHumanSystemPrompt(userTitle, persona);

  const abortController = new AbortController();
  req.on("close", () => {
    abortController.abort();
  });

  try {
    if (provider === "ollama") {
      const baseUrl = getOllamaBaseUrl();
      const targetModel = model || process.env.OLLAMA_MODEL?.trim() || "qwen3:4b";

      sendEvent("status", { status: "thinking", message: "Connecting to local neural core..." });

      const upstream = await fetch(`${baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: targetModel,
          messages: [
            { role: "system", content: system },
            ...history,
            { role: "user", content: prompt },
          ],
          stream: true,
          options: {
            temperature: 0.7,
            num_predict: 450,
          },
        }),
        signal: abortController.signal,
      });

      if (!upstream.ok || !upstream.body) {
        sendEvent("error", {
          error: `Ollama service unreachable or returned error ${upstream.status}`,
          code: "OLLAMA_STREAM_ERROR",
        });
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let fullContent = "";
      let buffer = "";
      let hasReportedStreaming = false;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;

          try {
            const parsed = JSON.parse(trimmed) as {
              message?: { content?: string; thinking?: string };
              done?: boolean;
            };

            const contentChunk = parsed?.message?.content || "";
            const thinkingChunk = parsed?.message?.thinking || "";

            if (thinkingChunk && !contentChunk && !hasReportedStreaming) {
              sendEvent("status", { status: "thinking", message: "Synthesizing contextual analysis..." });
            }

            if (contentChunk) {
              if (!hasReportedStreaming) {
                hasReportedStreaming = true;
                sendEvent("status", { status: "streaming", message: "Delivering response..." });
              }
              fullContent += contentChunk;
              sendEvent("chunk", { text: contentChunk });
            }

            if (parsed.done) {
              sendEvent("done", {
                fullText: fullContent,
                provider: "ollama",
                model: targetModel,
              });
              res.end();
              return;
            }
          } catch {
            // Ignore partial JSON parse errors
          }
        }
      }

      sendEvent("done", { fullText: fullContent, provider: "ollama", model: targetModel });
      res.end();
      return;
    }

    // Fallback non-Ollama streaming (for OpenAI / Gemini)
    sendEvent("status", { status: "thinking", message: "Querying cloud model..." });
    const secrets = (req.app.locals.aiSecrets as { openaiApiKey?: string; geminiApiKey?: string }) || {};
    const openaiKey = secrets.openaiApiKey || process.env.OPENAI_API_KEY?.trim() || cleanText(req.body?.apiKey, 200);

    if (provider === "openai" && openaiKey) {
      const upstream = await fetch("https://api.openai.com/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${openaiKey}` },
        body: JSON.stringify({
          model: model || "gpt-4o-mini",
          messages: [{ role: "system", content: system }, ...history, { role: "user", content: prompt }],
          temperature: 0.75,
          max_tokens: 300,
          stream: true,
        }),
        signal: abortController.signal,
      });

      if (!upstream.ok || !upstream.body) {
        sendEvent("error", { error: "OpenAI stream request failed", code: "OPENAI_STREAM_ERROR" });
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let fullContent = "";
      let buffer = "";

      sendEvent("status", { status: "streaming", message: "Delivering OpenAI response..." });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          const payload = trimmed.slice(6);
          if (payload === "[DONE]") {
            sendEvent("done", { fullText: fullContent, provider: "openai", model: model || "gpt-4o-mini" });
            res.end();
            return;
          }
          try {
            const parsed = JSON.parse(payload) as { choices?: Array<{ delta?: { content?: string } }> };
            const delta = parsed?.choices?.[0]?.delta?.content || "";
            if (delta) {
              fullContent += delta;
              sendEvent("chunk", { text: delta });
            }
          } catch {
            // ignore
          }
        }
      }

      sendEvent("done", { fullText: fullContent, provider: "openai", model: model || "gpt-4o-mini" });
      res.end();
      return;
    }

    const geminiKey = secrets.geminiApiKey || process.env.GEMINI_API_KEY?.trim() || cleanText(req.body?.apiKey, 200);
    if (provider === "gemini" && geminiKey) {
      const targetModel = model === "gemini-3.5-flash-lite" ? model : "gemini-3.5-flash-lite";
      const geminiContents = [
        ...history.map((turn) => ({
          role: turn.role === "assistant" ? "model" : "user",
          parts: [{ text: turn.content }],
        })),
        { role: "user", parts: [{ text: prompt }] },
      ];

      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${targetModel}:streamGenerateContent?alt=sse`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": geminiKey },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: geminiContents,
            generationConfig: { temperature: 0.75, maxOutputTokens: 350 },
          }),
          signal: abortController.signal,
        }
      );

      if (!upstream.ok || !upstream.body) {
        sendEvent("error", { error: "Gemini stream request failed", code: "GEMINI_STREAM_ERROR" });
        res.end();
        return;
      }

      const reader = upstream.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let fullContent = "";
      let buffer = "";

      sendEvent("status", { status: "streaming", message: "Delivering Gemini response..." });

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data: ")) continue;
          const payload = trimmed.slice(6);
          try {
            const parsed = JSON.parse(payload) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            const delta = parsed?.candidates?.[0]?.content?.parts?.[0]?.text || "";
            if (delta) {
              fullContent += delta;
              sendEvent("chunk", { text: delta });
            }
          } catch {
            // ignore partial SSE chunk
          }
        }
      }

      sendEvent("done", { fullText: fullContent, provider: "gemini", model: targetModel });
      res.end();
      return;
    }

    sendEvent("error", {
      error: `Streaming is not configured for provider '${provider}'. Start Ollama locally with 'ollama serve'.`,
      code: "AI_PROVIDER_UNAVAILABLE",
    });
    res.end();
  } catch {
    if (!abortController.signal.aborted) {
      sendEvent("error", {
        error: safeUpstreamFailure(provider),
        code: "STREAM_FAILED",
      });
      res.end();
    }
  }
});

export { router as aiRouter };
