/**
 * TEJVION Memory & Personalization Types (Phase 4 Architecture)
 */

export type MemoryCategory = "preference" | "fact" | "instruction" | "context";

export interface MemoryItem {
  id: string;
  text: string;
  category: MemoryCategory;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryConfig {
  maxItems: number;
  maxItemLength: number;
  storageType: "local_file";
  storageLocation: string;
}

export interface MemoryStateResponse {
  enabled: boolean;
  items: MemoryItem[];
  config: MemoryConfig;
}

export interface CreateMemoryRequest {
  text: string;
  category?: MemoryCategory;
}

export interface UpdateMemoryRequest {
  text: string;
  category?: MemoryCategory;
}

export interface SetMemoryStatusRequest {
  enabled: boolean;
}

export interface MemoryPersonalizationContext {
  enabled: boolean;
  relevantPreferences: string[];
  disclaimer: string;
}
