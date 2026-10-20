import type { PermissionLevel, ToolPermissionState } from "@tejvion/shared";

export class PermissionManager {
  private permissions: Map<string, PermissionLevel> = new Map();
  private updatedTimestamps: Map<string, string> = new Map();

  constructor(defaultPermissions?: Record<string, PermissionLevel>) {
    if (defaultPermissions) {
      for (const [toolId, level] of Object.entries(defaultPermissions)) {
        this.setPermission(toolId, level);
      }
    }
  }

  public getPermission(toolId: string, defaultLevel: PermissionLevel = "no_access"): PermissionLevel {
    return this.permissions.get(toolId) ?? defaultLevel;
  }

  public setPermission(toolId: string, level: PermissionLevel): void {
    this.permissions.set(toolId, level);
    this.updatedTimestamps.set(toolId, new Date().toISOString());
  }

  public revokePermission(toolId: string): void {
    this.permissions.set(toolId, "no_access");
    this.updatedTimestamps.set(toolId, new Date().toISOString());
  }

  public consumeOneTimePermission(toolId: string): void {
    this.tryConsumeOneTimePermission(toolId);
  }

  /**
   * Atomically checks and consumes a one_time permission.
   * Returns true if permission was 'one_time' and was transitioned to 'no_access'.
   * Returns false if permission was not 'one_time' (already consumed or different level).
   */
  public tryConsumeOneTimePermission(toolId: string): boolean {
    if (this.permissions.get(toolId) === "one_time") {
      this.permissions.set(toolId, "no_access");
      this.updatedTimestamps.set(toolId, new Date().toISOString());
      return true;
    }
    return false;
  }

  public getAllPermissions(): ToolPermissionState[] {
    const states: ToolPermissionState[] = [];
    for (const [toolId, level] of this.permissions.entries()) {
      states.push({
        toolId,
        level,
        updatedAt: this.updatedTimestamps.get(toolId) ?? new Date().toISOString(),
      });
    }
    return states;
  }

  public reset(): void {
    this.permissions.clear();
    this.updatedTimestamps.clear();
  }
}

export const defaultPermissionManager = new PermissionManager();
