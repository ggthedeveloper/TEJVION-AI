import type {
  HealthResponse,
  ToolDefinition,
  PermissionLevel,
  PendingAction,
  ActionHistoryEntry,
  ExecuteToolResponse,
  MemoryItem,
  MemoryCategory,
  MemoryStateResponse,
  MemoryPersonalizationContext,
  Task,
  CreateTaskRequest,
  UpdateTaskRequest,
  Note,
  CreateNoteRequest,
  UpdateNoteRequest,
  PlanEntry,
  SavePlanRequest,
  Reminder,
  CreateReminderRequest,
  UpdateReminderRequest,
  ProductivityStateResponse,
  TaskStatus,
  TaskPriority,
  IntegrationInfo,
  AutomationTemplate,
  AutomationPreviewResponse,
  AutomationExecutionResponse,
} from "@tejvion/shared";

function getApiUrl(endpoint: string): string {
  if (
    typeof window !== "undefined" &&
    window.location?.origin &&
    window.location.origin.startsWith("http")
  ) {
    return endpoint;
  }
  return `http://127.0.0.1:3001${endpoint}`;
}

export interface AIStatusResponse {
  provider: "ollama" | "openai" | "gemini";
  status: "connected" | "disconnected";
  reachable: boolean;
  baseUrl: string;
  activeModel: string;
  availableModels: string[];
  version: string;
  isConfigured: boolean;
  cloudProviders: {
    openai: boolean;
    gemini: boolean;
  };
  setupInstructions: {
    install: string;
    start: string;
    pull: string;
  } | null;
}

export async function fetchAIStatus(): Promise<AIStatusResponse> {
  const response = await fetch(getApiUrl("/api/ai/status"), {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Failed to check AI status: ${response.status}`);
  }
  return await response.json();
}

export async function fetchAvailableModels(): Promise<string[]> {
  try {
    const response = await fetch(getApiUrl("/api/ai/models"), {
      method: "GET",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data?.models) ? data.models : [];
  } catch {
    return [];
  }
}

export async function requestAIChat(input: {
  provider?: "ollama" | "openai" | "gemini";
  model?: string;
  apiKey?: string;
  prompt: string;
  userTitle?: string;
  persona?: string;
  history?: Array<{ sender: "user" | "agent"; text: string }>;
}): Promise<{ text: string; provider: "ollama" | "openai" | "gemini"; model?: string }> {
  const response = await fetch(getApiUrl("/api/ai/chat"), {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(input),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `AI request failed with status ${response.status}`);
  return data;
}

export interface StreamCallbacks {
  onStatus?: (status: { status: "thinking" | "streaming"; message: string }) => void;
  onChunk?: (chunk: string) => void;
  onDone?: (doneData: { fullText: string; provider: string; model?: string }) => void;
  onError?: (err: Error) => void;
}

export async function streamAIChat(
  input: {
    provider?: "ollama" | "openai" | "gemini";
    model?: string;
    apiKey?: string;
    prompt: string;
    userTitle?: string;
    persona?: string;
    history?: Array<{ sender: "user" | "agent"; text: string }>;
  },
  callbacks: StreamCallbacks,
  signal?: AbortSignal
): Promise<void> {
  try {
    if (input.provider === "openai" || input.provider === "gemini") {
      callbacks.onStatus?.({ status: "thinking", message: `Connecting to ${input.provider.toUpperCase()}...` });
      const data = await requestAIChat(input);
      callbacks.onStatus?.({ status: "streaming", message: "Delivering response..." });
      callbacks.onChunk?.(data.text);
      callbacks.onDone?.({ fullText: data.text, provider: data.provider, model: data.model });
      return;
    }

    const response = await fetch(getApiUrl("/api/ai/chat/stream"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
      signal,
    });

    if (!response.ok || !response.body) {
      throw new Error(`Stream connection failed with status ${response.status}`);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let currentEvent = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
          currentEvent = "";
          continue;
        }

        if (trimmed.startsWith("event: ")) {
          currentEvent = trimmed.slice(7).trim();
          continue;
        }

        if (trimmed.startsWith("data: ")) {
          const rawData = trimmed.slice(6).trim();
          try {
            const data = JSON.parse(rawData);
            if (currentEvent === "status") {
              callbacks.onStatus?.(data);
            } else if (currentEvent === "chunk") {
              if (data.text) callbacks.onChunk?.(data.text);
            } else if (currentEvent === "done") {
              callbacks.onDone?.(data);
            } else if (currentEvent === "error") {
              callbacks.onError?.(new Error(data.error || "Streaming error"));
            }
          } catch {
            // ignore partial JSON parse errors
          }
        }
      }
    }
  } catch (err) {
    if (signal?.aborted) return;
    callbacks.onError?.(err instanceof Error ? err : new Error(String(err)));
  }
}

/**
 * Fetches system health status from the backend API.
 */
export async function fetchHealth(): Promise<HealthResponse> {
  const response = await fetch(getApiUrl("/api/health"), {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Health check failed with status: ${response.status}`);
  }

  const data: HealthResponse = await response.json();
  return data;
}

export type ToolWithPermission = ToolDefinition & {
  currentPermission: PermissionLevel;
};

/**
 * Fetches all registered tools, their operational statuses, and current permission levels.
 */
export async function fetchTools(): Promise<ToolWithPermission[]> {
  const response = await fetch(getApiUrl("/api/tools"), {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch tools: ${response.status}`);
  }

  const data = await response.json();
  return data.tools;
}

/**
 * Requests execution of a tool or registers a pending action for confirmation.
 */
export async function executeTool(
  toolId: string,
  params: Record<string, unknown>,
  permissionGrant?: PermissionLevel
): Promise<ExecuteToolResponse> {
  const response = await fetch(getApiUrl("/api/tools/execute"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ toolId, params, permissionGrant }),
  });

  const data = await response.json();
  return data;
}

/**
 * Fetches all active pending actions waiting for user confirmation.
 */
export async function fetchPendingActions(): Promise<PendingAction[]> {
  const response = await fetch(getApiUrl("/api/tools/actions/pending"), {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch pending actions: ${response.status}`);
  }

  const data = await response.json();
  return data.pendingActions;
}

/**
 * Confirms and executes a pending action using its canonical hash.
 */
export async function confirmAction(
  actionId: string,
  canonicalHash: string
): Promise<ExecuteToolResponse> {
  const response = await fetch(getApiUrl(`/api/tools/actions/${actionId}/confirm`), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ canonicalHash }),
  });

  const data = await response.json();
  return data;
}

/**
 * Cancels a pending action.
 */
export async function cancelAction(
  actionId: string,
  reason?: string
): Promise<{ success: boolean; actionId: string }> {
  const response = await fetch(getApiUrl(`/api/tools/actions/${actionId}/cancel`), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ reason }),
  });

  if (!response.ok) {
    throw new Error(`Failed to cancel action: ${response.status}`);
  }

  const data = await response.json();
  return data;
}

/**
 * Fetches action audit history log.
 */
export async function fetchActionHistory(): Promise<ActionHistoryEntry[]> {
  const response = await fetch(getApiUrl("/api/tools/history"), {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch action history: ${response.status}`);
  }

  const data = await response.json();
  return data.history;
}

/**
 * Updates permission level for a specific tool.
 */
export async function updateToolPermission(
  toolId: string,
  level: PermissionLevel
): Promise<{ success: boolean; toolId: string; level: PermissionLevel }> {
  const response = await fetch(getApiUrl(`/api/tools/permissions/${toolId}`), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ level }),
  });

  if (!response.ok) {
    throw new Error(`Failed to update permission: ${response.status}`);
  }

  const data = await response.json();
  return data;
}

/**
 * Fetches the current memory state, configuration, and all stored items.
 */
export async function fetchMemoryState(): Promise<MemoryStateResponse> {
  const response = await fetch(getApiUrl("/api/memory"), {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch memory state: ${response.status}`);
  }

  const data = await response.json();
  return data;
}

/**
 * Enables or disables the memory system.
 */
export async function setMemoryStatus(
  enabled: boolean
): Promise<{ success: boolean; enabled: boolean }> {
  const response = await fetch(getApiUrl("/api/memory/status"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ enabled }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to set memory status: ${response.status}`);
  }

  return data;
}

/**
 * Explicitly saves a new memory item.
 */
export async function addMemoryItem(
  text: string,
  category: MemoryCategory = "preference"
): Promise<{ success: boolean; item: MemoryItem }> {
  const response = await fetch(getApiUrl("/api/memory"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ text, category }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to add memory item: ${response.status}`);
  }

  return data;
}

/**
 * Updates an existing memory item.
 */
export async function updateMemoryItem(
  id: string,
  text: string,
  category?: MemoryCategory
): Promise<{ success: boolean; item: MemoryItem }> {
  const response = await fetch(getApiUrl(`/api/memory/${id}`), {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ text, category }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to update memory item: ${response.status}`);
  }

  return data;
}

/**
 * Deletes a single memory item by ID.
 */
export async function deleteMemoryItem(
  id: string
): Promise<{ success: boolean; id: string }> {
  const response = await fetch(getApiUrl(`/api/memory/${id}`), {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to delete memory item: ${response.status}`);
  }

  return data;
}

/**
 * Clears all saved memories.
 */
export async function clearAllMemories(): Promise<{ success: boolean; clearedCount: number }> {
  const response = await fetch(getApiUrl("/api/memory"), {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to clear memories: ${response.status}`);
  }

  return data;
}

/**
 * Fetches the active personalization context.
 */
export async function fetchPersonalizationContext(): Promise<MemoryPersonalizationContext> {
  const response = await fetch(getApiUrl("/api/memory/personalization"), {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch personalization context: ${response.status}`);
  }

  const data = await response.json();
  return data;
}

// ==========================================
// PHASE 5: PRODUCTIVITY API FUNCTIONS
// ==========================================

/**
 * Fetches full productivity state (tasks, notes, plans, reminders, and config).
 */
export async function fetchProductivityState(): Promise<ProductivityStateResponse> {
  const response = await fetch(getApiUrl("/api/productivity"), {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch productivity state: ${response.status}`);
  }

  return response.json();
}

/**
 * Fetches tasks with optional filtering.
 */
export async function fetchTasks(filter?: {
  status?: TaskStatus;
  priority?: TaskPriority;
  search?: string;
}): Promise<Task[]> {
  const params = new URLSearchParams();
  if (filter?.status) params.set("status", filter.status);
  if (filter?.priority) params.set("priority", filter.priority);
  if (filter?.search) params.set("search", filter.search);

  const qs = params.toString() ? `?${params.toString()}` : "";
  const response = await fetch(getApiUrl(`/api/productivity/tasks${qs}`), {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch tasks: ${response.status}`);
  }

  const data = await response.json();
  return data.tasks;
}

/**
 * Creates a new task.
 */
export async function createTask(
  req: CreateTaskRequest
): Promise<{ success: boolean; task: Task }> {
  const response = await fetch(getApiUrl("/api/productivity/tasks"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(req),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to create task: ${response.status}`);
  }

  return data;
}

/**
 * Updates an existing task.
 */
export async function updateTask(
  id: string,
  req: UpdateTaskRequest
): Promise<{ success: boolean; task: Task }> {
  const response = await fetch(getApiUrl(`/api/productivity/tasks/${id}`), {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(req),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to update task: ${response.status}`);
  }

  return data;
}

/**
 * Deletes a task by ID.
 */
export async function deleteTask(id: string): Promise<{ success: boolean; id: string }> {
  const response = await fetch(getApiUrl(`/api/productivity/tasks/${id}`), {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to delete task: ${response.status}`);
  }

  return data;
}

/**
 * Fetches notes with optional text search.
 */
export async function fetchNotes(search?: string): Promise<Note[]> {
  const qs = search ? `?search=${encodeURIComponent(search)}` : "";
  const response = await fetch(getApiUrl(`/api/productivity/notes${qs}`), {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch notes: ${response.status}`);
  }

  const data = await response.json();
  return data.notes;
}

/**
 * Creates a new note.
 */
export async function createNote(
  req: CreateNoteRequest
): Promise<{ success: boolean; note: Note }> {
  const response = await fetch(getApiUrl("/api/productivity/notes"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(req),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to create note: ${response.status}`);
  }

  return data;
}

/**
 * Updates an existing note.
 */
export async function updateNote(
  id: string,
  req: UpdateNoteRequest
): Promise<{ success: boolean; note: Note }> {
  const response = await fetch(getApiUrl(`/api/productivity/notes/${id}`), {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(req),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to update note: ${response.status}`);
  }

  return data;
}

/**
 * Deletes a note by ID.
 */
export async function deleteNote(id: string): Promise<{ success: boolean; id: string }> {
  const response = await fetch(getApiUrl(`/api/productivity/notes/${id}`), {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to delete note: ${response.status}`);
  }

  return data;
}

/**
 * Fetches all daily plans.
 */
export async function fetchPlans(): Promise<PlanEntry[]> {
  const response = await fetch(getApiUrl("/api/productivity/plans"), {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch plans: ${response.status}`);
  }

  const data = await response.json();
  return data.plans;
}

/**
 * Saves or updates a daily plan for a specific date (YYYY-MM-DD).
 */
export async function savePlan(
  req: SavePlanRequest
): Promise<{ success: boolean; plan: PlanEntry }> {
  const response = await fetch(getApiUrl("/api/productivity/plans"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(req),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to save plan: ${response.status}`);
  }

  return data;
}

/**
 * Deletes a plan entry for a specific date.
 */
export async function deletePlan(date: string): Promise<{ success: boolean; date: string }> {
  const response = await fetch(getApiUrl(`/api/productivity/plans/${date}`), {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to delete plan: ${response.status}`);
  }

  return data;
}

/**
 * Fetches all scheduled reminders.
 */
export async function fetchReminders(): Promise<Reminder[]> {
  const response = await fetch(getApiUrl("/api/productivity/reminders"), {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch reminders: ${response.status}`);
  }

  const data = await response.json();
  return data.reminders;
}

/**
 * Creates a new scheduled reminder.
 */
export async function createReminder(
  req: CreateReminderRequest
): Promise<{ success: boolean; reminder: Reminder }> {
  const response = await fetch(getApiUrl("/api/productivity/reminders"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(req),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to create reminder: ${response.status}`);
  }

  return data;
}

/**
 * Updates a reminder.
 */
export async function updateReminder(
  id: string,
  req: UpdateReminderRequest
): Promise<{ success: boolean; reminder: Reminder }> {
  const response = await fetch(getApiUrl(`/api/productivity/reminders/${id}`), {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(req),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to update reminder: ${response.status}`);
  }

  return data;
}

/**
 * Dismisses a reminder.
 */
export async function dismissReminder(
  id: string
): Promise<{ success: boolean; reminder: Reminder }> {
  const response = await fetch(getApiUrl(`/api/productivity/reminders/${id}/dismiss`), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to dismiss reminder: ${response.status}`);
  }

  return data;
}

/**
 * Snoozes a reminder for a given number of minutes (default 15).
 */
export async function snoozeReminder(
  id: string,
  minutes = 15
): Promise<{ success: boolean; reminder: Reminder }> {
  const response = await fetch(getApiUrl(`/api/productivity/reminders/${id}/snooze`), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ minutes }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to snooze reminder: ${response.status}`);
  }

  return data;
}

/**
 * Deletes a reminder by ID.
 */
export async function deleteReminder(
  id: string
): Promise<{ success: boolean; id: string }> {
  const response = await fetch(getApiUrl(`/api/productivity/reminders/${id}`), {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to delete reminder: ${response.status}`);
  }

  return data;
}

/**
 * Checks for due reminders in the active session.
 * Evaluates against the server's trusted authoritative clock.
 */
export async function checkDueReminders(): Promise<{ triggered: Reminder[]; count: number }> {
  const response = await fetch(getApiUrl("/api/productivity/reminders/check"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to check due reminders: ${response.status}`);
  }

  return data;
}

// ==========================================
// PHASE 6: INTEGRATION CENTER & AUTOMATIONS
// ==========================================

/**
 * Fetches all registered integrations and their truthful connection states.
 */
export async function fetchIntegrations(): Promise<IntegrationInfo[]> {
  const response = await fetch(getApiUrl("/api/integrations"), {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to fetch integrations: ${response.status}`);
  }

  return data.integrations;
}

/**
 * Tests querying an integration.
 */
export async function testIntegration(
  id: string,
  params?: Record<string, unknown>
): Promise<{ success: boolean; data?: unknown; error?: string; isUntrustedData?: boolean }> {
  const response = await fetch(getApiUrl(`/api/integrations/${encodeURIComponent(id)}/test`), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ params }),
  });

  const data = await response.json();
  if (!response.ok) {
    return {
      success: false,
      error: data.error || `Integration query failed with status: ${response.status}`,
    };
  }

  return data;
}

/**
 * Safely disconnects/disables an integration locally.
 */
export async function disconnectIntegration(id: string): Promise<{ success: boolean; status: string }> {
  const response = await fetch(getApiUrl(`/api/integrations/${encodeURIComponent(id)}/disconnect`), {
    method: "POST",
    headers: {
      Accept: "application/json",
    },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to disconnect integration: ${response.status}`);
  }

  return data;
}

/**
 * Reconnects a locally disconnected integration.
 */
export async function reconnectIntegration(id: string): Promise<{ success: boolean; integration: IntegrationInfo }> {
  const response = await fetch(getApiUrl(`/api/integrations/${encodeURIComponent(id)}/reconnect`), {
    method: "POST",
    headers: {
      Accept: "application/json",
    },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to reconnect integration: ${response.status}`);
  }

  return data;
}

/**
 * Fetches available bounded automation templates.
 */
export async function fetchAutomations(): Promise<AutomationTemplate[]> {
  const response = await fetch(getApiUrl("/api/automations"), {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to fetch automations: ${response.status}`);
  }

  return data.templates;
}

/**
 * Generates an inspectable, non-destructive dry-run preview of an automation workflow.
 */
export async function previewAutomation(templateId: string): Promise<AutomationPreviewResponse> {
  const response = await fetch(getApiUrl("/api/automations/preview"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ templateId }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to generate automation preview: ${response.status}`);
  }

  return data;
}

/**
 * Triggers execution of a bounded automation workflow.
 */
export async function executeAutomation(
  templateId: string,
  executionId?: string
): Promise<AutomationExecutionResponse> {
  const response = await fetch(getApiUrl("/api/automations/execute"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ templateId, executionId }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to execute automation: ${response.status}`);
  }

  return data;
}

/**
 * Cancels an active or paused automation workflow.
 */
export async function cancelAutomation(
  executionId: string,
  reason?: string
): Promise<{ success: boolean; executionId: string }> {
  const response = await fetch(getApiUrl("/api/automations/cancel"), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ executionId, reason }),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Failed to cancel automation: ${response.status}`);
  }

  return data;
}

export interface MacContextResponse {
  platform: string;
  frontmostApp: string | null;
  runningApps: string[];
  installedApps: string[];
  timestamp: string;
}

/**
 * Fetches live macOS desktop context (frontmost app, running GUI apps, installed apps).
 */
export async function fetchMacContext(): Promise<MacContextResponse> {
  const response = await fetch(getApiUrl("/api/mac/context"), {
    method: "GET",
    headers: { Accept: "application/json" },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch Mac context: ${response.status}`);
  }

  return response.json();
}

