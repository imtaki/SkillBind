"use client";

import { useEffect, useRef, useState } from "react";
import { COMMAND } from "./command";
import { CheckGlyph, CopyGlyph } from "./linework";

type CopyState = "idle" | "copied" | "error";

function selectCommand(commandId: string) {
  const node = document.getElementById(commandId);
  if (!node) return;
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

export function CopyCommand({
  hint = "Run locally",
  commandId = "init-command",
}: {
  hint?: string;
  commandId?: string;
}) {
  const [state, setState] = useState<CopyState>("idle");
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    },
    [],
  );

  async function handleCopy() {
    if (resetTimer.current) clearTimeout(resetTimer.current);
    try {
      await navigator.clipboard.writeText(COMMAND);
      setState("copied");
      resetTimer.current = setTimeout(() => setState("idle"), 2600);
    } catch {
      selectCommand(commandId);
      setState("error");
      resetTimer.current = setTimeout(() => setState("idle"), 4200);
    }
  }

  const label =
    state === "copied"
      ? "Copied"
      : state === "error"
        ? "Copy failed"
        : "Copy command";
  const trailing =
    state === "copied"
      ? "Paste ready"
      : state === "error"
        ? "Select manually"
        : hint;
  const announcement =
    state === "copied"
      ? `Command copied to clipboard: ${COMMAND}`
      : state === "error"
        ? "Clipboard access failed. The command text is selected so you can copy it manually."
        : "";

  return (
    <div className="copy-control">
      <button
        type="button"
        className="copy-button"
        data-state={state}
        onClick={handleCopy}
      >
        <span className="copy-button-main">
          {state === "copied" ? <CheckGlyph /> : <CopyGlyph />}
          <span>{label}</span>
        </span>
        <span className="copy-button-hint">{trailing}</span>
      </button>
      <span className="sr-only" role="status" aria-live="polite">
        {announcement}
      </span>
    </div>
  );
}
