import React from "react";
import type { PendingAction } from "@tejvion/shared";
import { ShieldIcon, CheckIcon, CrossIcon, GlobeIcon, CpuIcon, FolderIcon, MicIcon } from "./Icons.js";

interface BrowserPermissionPromptProps {
  pendingAction: PendingAction | null;
  onConfirm: (action: PendingAction, preOpenedWindow?: Window | null) => void;
  onCancel: (action: PendingAction) => void;
  isProcessing?: boolean;
}

export function BrowserPermissionPrompt({
  pendingAction,
  onConfirm,
  onCancel,
  isProcessing = false,
}: BrowserPermissionPromptProps) {
  if (!pendingAction) return null;

  const toolId = pendingAction.toolId;
  const isMacApp = toolId === "mac_open_app";
  const isMacFolder = toolId === "mac_open_folder";

  const targetName =
    (pendingAction.params?.appName as string) ||
    (pendingAction.params?.folderName as string) ||
    (pendingAction.params?.url as string) ||
    (pendingAction.params?.targetResource as string) ||
    "https://www.google.com";

  const handleAllowClick = () => {
    let win: Window | null = null;
    try {
      if (!isMacApp && !isMacFolder && typeof window !== "undefined" && typeof window.open === "function") {
        win = window.open("about:blank", "_blank");
      }
    } catch {
      win = null;
    }
    onConfirm(pendingAction, win);
  };

  return (
    <div
      className="browser-permission-gate-card"
      role="alert"
      aria-live="assertive"
      data-testid="browser-permission-prompt"
    >
      <div className="permission-gate-glow" aria-hidden="true" />
      <div className="permission-gate-inner">
        <div className="gate-header">
          <div className="gate-icon-badge">
            {isMacApp ? <CpuIcon size={22} /> : isMacFolder ? <FolderIcon size={22} /> : <GlobeIcon size={22} />}
          </div>
          <div className="gate-title-meta">
            <span className="gate-pill">
              {isMacApp
                ? "PERMISSION REQUIRED • OPEN MAC APP"
                : isMacFolder
                ? "PERMISSION REQUIRED • OPEN MAC FOLDER"
                : "PERMISSION REQUIRED • OPEN IN NEW TAB"}
            </span>
            <h4 className="gate-heading">
              {isMacApp
                ? `Launch ${targetName}`
                : isMacFolder
                ? `Open ${targetName} Folder`
                : "Open Website in New Tab"}
            </h4>
          </div>
        </div>

        <div className="gate-body">
          <p className="gate-description">
            TEJVION is asking for your permission to open{" "}
            <strong>{targetName}</strong>{" "}
            {isMacApp ? "on your Mac." : isMacFolder ? "in Finder on your Mac." : "in a new browser tab."}
          </p>
          <div className="gate-security-notice">
            <ShieldIcon size={14} style={{ display: "inline-block", marginRight: "6px", verticalAlign: "middle" }} />
            <span>
              Explicit permission required. TEJVION does not have permission to access your Mac operating system, files, or folders.
            </span>
          </div>
          <div
            style={{
              marginTop: "10px",
              display: "flex",
              alignItems: "center",
              gap: "6px",
              fontSize: "0.82rem",
              color: "#38bdf8",
              fontWeight: 500,
            }}
          >
            <MicIcon size={13} />
            <span>Voice-enabled: Simply say <em>"Yes"</em>, <em>"Do it"</em>, or <em>"Sure"</em> to confirm hands-free.</span>
          </div>
        </div>

        <div className="gate-actions-row">
          <button
            type="button"
            className="btn-gate-allow"
            onClick={handleAllowClick}
            disabled={isProcessing}
            autoFocus
            aria-label="Allow opening website in new tab"
          >
            <CheckIcon size={16} style={{ display: "inline-block", marginRight: "6px", verticalAlign: "middle" }} />
            <span>{isProcessing ? "Opening..." : "Yes, Allow"}</span>
          </button>
          <button
            type="button"
            className="btn-gate-deny"
            onClick={() => onCancel(pendingAction)}
            disabled={isProcessing}
            aria-label="Cancel opening website"
          >
            <CrossIcon size={16} style={{ display: "inline-block", marginRight: "6px", verticalAlign: "middle" }} />
            <span>Cancel</span>
          </button>
        </div>
      </div>
    </div>
  );
}
