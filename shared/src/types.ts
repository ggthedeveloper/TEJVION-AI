/**
 * TEJVION Shared Types (Phase 1 Foundation)
 */

export interface HealthResponse {
  status: "ok";
  timestamp: string;
  version: string;
  service: string;
}

export interface ErrorResponse {
  error: string;
  code?: string;
  requestId?: string;
}
