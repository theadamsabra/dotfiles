/**
 * python-lint: automatically run `ruff check` on every .py file the agent
 * writes or edits, and append the results to the tool result so the model
 * always sees lint feedback.
 *
 * Install: ~/.pi/agent/extensions/python-lint/index.ts (global) or
 * .pi/extensions/python-lint/index.ts (project-local). Hot-reload with /reload.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { isEditToolResult, isWriteToolResult, type ExtensionAPI } from "@earendil-works/pi-coding-agent";

const LINT_TIMEOUT_MS = 15_000;
const MAX_OUTPUT_BYTES = 8_000;

/** Run `ruff check` on a file. Returns trimmed output, or null on failure/timeout. */
function runRuff(file: string, cwd: string, signal: AbortSignal | undefined): Promise<string | null> {
  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn("ruff", ["check", file, "--output-format", "concise", "--no-fix"], {
        cwd,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch {
      resolve(null);
      return;
    }

    let out = "";
    let done = false;
    let bytes = 0;
    const finish = (value: string | null) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve(value);
      }
    };

    const timer = setTimeout(() => {
      child.kill();
      finish(null);
    }, LINT_TIMEOUT_MS);

    const abort = () => child.kill();
    signal?.addEventListener("abort", abort, { once: true });

    const onData = (d: Buffer) => {
      if (bytes < MAX_OUTPUT_BYTES) out += d.subarray(0, MAX_OUTPUT_BYTES - bytes).toString();
      bytes += d.length;
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", onData);
    child.on("error", () => finish(null)); // e.g. ruff not installed
    child.on("close", () => finish(out.trim()));
  });
}

export default function (pi: ExtensionAPI) {
  pi.on("tool_result", async (event, ctx) => {
    // Only react to the built-in write and edit tools.
    if (!(isWriteToolResult(event) || isEditToolResult(event))) return;
    // Don't lint files the agent failed to write.
    if (event.isError) return;

    const input = event.input as { path?: string };
    const relPath = input.path;
    if (!relPath || !relPath.endsWith(".py")) return;

    const absPath = path.resolve(ctx.cwd, relPath);
    if (!existsSync(absPath)) return;

    const output = await runRuff(absPath, ctx.cwd, ctx.signal);
    if (output === null) return; // ruff missing or timed out: stay silent

    const clean = output === "" || output.includes("All checks passed");
    const block = clean
      ? `\n\n[python-lint] ruff check ${relPath}: no issues`
      : `\n\n[python-lint] ruff check ${relPath}:\n${output}`;

    return {
      content: [...event.content, { type: "text", text: block }],
      structuredContent: event.structuredContent,
    };
  });
}