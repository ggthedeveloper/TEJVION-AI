import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import type {
  MemoryCategory,
  MemoryItem,
  MemoryConfig,
  MemoryPersonalizationContext,
} from "@tejvion/shared";
import { validateMemoryContent } from "./sanitizer.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const defaultStorageDir = path.resolve(__dirname, "../../data");
const defaultStoragePath = path.join(defaultStorageDir, "memories.json");

export interface MemoryStoreOptions {
  storagePath?: string;
  inMemoryOnly?: boolean;
  maxItems?: number;
  maxItemLength?: number;
}

export class MemoryStore {
  private enabled: boolean = false; // OFF by default
  private items: MemoryItem[] = [];
  public storagePath: string;
  private inMemoryOnly: boolean;
  private maxItems: number;
  private maxItemLength: number;

  constructor(options: MemoryStoreOptions = {}) {
    this.inMemoryOnly = options.inMemoryOnly ?? false;
    this.storagePath = options.storagePath ?? defaultStoragePath;
    this.maxItems = options.maxItems ?? 100;
    this.maxItemLength = options.maxItemLength ?? 500;

    if (!this.inMemoryOnly) {
      this.loadFromDisk();
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(enabled: boolean):
    | { success: true; enabled: boolean }
    | { success: false; error: string; code: string } {
    const nextEnabled = Boolean(enabled);
    const persistResult = this.persistState(this.items, nextEnabled);
    if (!persistResult.success) {
      return persistResult;
    }
    return { success: true, enabled: this.enabled };
  }

  public getAll(): MemoryItem[] {
    return [...this.items];
  }

  public getById(id: string): MemoryItem | undefined {
    return this.items.find((item) => item.id === id);
  }

  public add(
    text: string,
    category: MemoryCategory = "preference"
  ):
    | { success: true; item: MemoryItem }
    | { success: false; error: string; code: string } {
    if (!this.enabled) {
      return {
        success: false,
        error: "Memory is currently disabled. Enable memory before saving items.",
        code: "MEMORY_DISABLED",
      };
    }

    if (this.items.length >= this.maxItems) {
      return {
        success: false,
        error: `Memory capacity reached (maximum ${this.maxItems} items).`,
        code: "MEMORY_CAPACITY_REACHED",
      };
    }

    const validation = validateMemoryContent(text);
    if (!validation.allowed || !validation.normalizedText) {
      return {
        success: false,
        error: validation.reason ?? "Invalid memory content.",
        code: "INVALID_MEMORY_CONTENT",
      };
    }

    const validCategories: MemoryCategory[] = ["preference", "fact", "instruction", "context"];
    const finalCategory: MemoryCategory = validCategories.includes(category)
      ? category
      : "preference";

    const now = new Date().toISOString();
    const item: MemoryItem = {
      id: crypto.randomUUID(),
      text: validation.normalizedText,
      category: finalCategory,
      createdAt: now,
      updatedAt: now,
    };

    const nextItems = [item, ...this.items];
    const persistResult = this.persistState(nextItems, this.enabled);
    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true, item };
  }

  public update(
    id: string,
    text: string,
    category?: MemoryCategory
  ):
    | { success: true; item: MemoryItem }
    | { success: false; error: string; code: string } {
    if (!this.enabled) {
      return {
        success: false,
        error: "Memory is currently disabled. Enable memory before updating items.",
        code: "MEMORY_DISABLED",
      };
    }

    const item = this.items.find((i) => i.id === id);
    if (!item) {
      return {
        success: false,
        error: "Memory item not found.",
        code: "ITEM_NOT_FOUND",
      };
    }

    const validation = validateMemoryContent(text);
    if (!validation.allowed || !validation.normalizedText) {
      return {
        success: false,
        error: validation.reason ?? "Invalid memory content.",
        code: "INVALID_MEMORY_CONTENT",
      };
    }

    const validCategories: MemoryCategory[] = ["preference", "fact", "instruction", "context"];
    const nextItems = this.items.map((i) => {
      if (i.id !== id) return i;
      return {
        ...i,
        text: validation.normalizedText!,
        category: category && validCategories.includes(category) ? category : i.category,
        updatedAt: new Date().toISOString(),
      };
    });

    const persistResult = this.persistState(nextItems, this.enabled);
    if (!persistResult.success) {
      return persistResult;
    }

    const updatedItem = this.getById(id)!;
    return { success: true, item: updatedItem };
  }

  public delete(id: string):
    | { success: true; deleted: boolean }
    | { success: false; error: string; code: string } {
    const item = this.getById(id);
    if (!item) {
      return { success: true, deleted: false };
    }

    const nextItems = this.items.filter((i) => i.id !== id);
    const persistResult = this.persistState(nextItems, this.enabled);
    if (!persistResult.success) {
      return persistResult;
    }

    return { success: true, deleted: true };
  }

  public clear():
    | { success: true; clearedCount: number }
    | { success: false; error: string; code: string } {
    const count = this.items.length;
    const persistResult = this.persistState([], this.enabled);
    if (!persistResult.success) {
      return persistResult;
    }
    return { success: true, clearedCount: count };
  }

  public getPersonalizationContext(_currentInstruction?: string): MemoryPersonalizationContext {
    if (!this.enabled) {
      return {
        enabled: false,
        relevantPreferences: [],
        disclaimer: "Memory is disabled. No saved preferences are used.",
      };
    }

    // Current user instructions strictly override saved preferences
    const activePreferences = this.items.map((i) => i.text);

    return {
      enabled: true,
      relevantPreferences: activePreferences,
      disclaimer: "Current user instructions always override saved preferences.",
    };
  }

  public getConfig(): MemoryConfig {
    return {
      maxItems: this.maxItems,
      maxItemLength: this.maxItemLength,
      storageType: "local_file",
      storageLocation: "server/data/memories.json",
    };
  }

  public reset(): void {
    this.enabled = false;
    this.items = [];
    if (!this.inMemoryOnly && fs.existsSync(this.storagePath)) {
      try {
        fs.unlinkSync(this.storagePath);
      } catch {
        // ignore
      }
    }
  }

  private loadFromDisk(): void {
    try {
      if (fs.existsSync(this.storagePath)) {
        const raw = fs.readFileSync(this.storagePath, "utf8");
        const parsed = JSON.parse(raw);
        if (typeof parsed === "object" && parsed !== null) {
          this.enabled = Boolean(parsed.enabled);
          if (Array.isArray(parsed.items)) {
            this.items = parsed.items.filter(
              (i: unknown) =>
                typeof i === "object" &&
                i !== null &&
                typeof (i as MemoryItem).id === "string" &&
                typeof (i as MemoryItem).text === "string"
            );
          }
        }
      }
    } catch {
      // If parsing fails or file is corrupt, fail closed with safe empty state
      this.enabled = false;
      this.items = [];
    }
  }

  /**
   * Safe atomic persistence:
   * 1. Prepares candidate next state payload.
   * 2. Writes to temporary file (.tmp).
   * 3. Renames temporary file to final target path.
   * 4. ONLY upon durable success is the in-memory state updated.
   * 5. If writing or renaming fails, cleans up ONLY the temporary file, preserves existing
   *    valid storage file untouched, and returns code 'PERSISTENCE_ERROR'.
   */
  private persistState(
    nextItems: MemoryItem[],
    nextEnabled: boolean
  ): { success: true } | { success: false; error: string; code: "PERSISTENCE_ERROR" } {
    if (this.inMemoryOnly) {
      this.items = nextItems;
      this.enabled = nextEnabled;
      return { success: true };
    }

    let tmpPath: string | null = null;
    try {
      const dir = path.dirname(this.storagePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }

      const payload = JSON.stringify(
        {
          version: "1.0.0",
          enabled: nextEnabled,
          updatedAt: new Date().toISOString(),
          items: nextItems,
        },
        null,
        2
      );

      // Atomic file write: write to unique .tmp file then rename
      tmpPath = `${this.storagePath}.${crypto.randomUUID()}.tmp`;
      fs.writeFileSync(tmpPath, payload, "utf8");
      fs.renameSync(tmpPath, this.storagePath);

      // Durable write succeeded: publish state to in-memory store
      this.items = nextItems;
      this.enabled = nextEnabled;
      return { success: true };
    } catch {
      // Safely clean up only the temporary file created by this operation
      if (tmpPath) {
        try {
          if (fs.existsSync(tmpPath)) {
            fs.unlinkSync(tmpPath);
          }
        } catch {
          // Never throw from cleanup; never touch the existing valid storagePath
        }
      }

      // Do NOT mutate in-memory state; it remains consistent with the valid disk state
      return {
        success: false,
        error: "Failed to persist memory data to storage.",
        code: "PERSISTENCE_ERROR",
      };
    }
  }
}

export const defaultMemoryStore = new MemoryStore();
