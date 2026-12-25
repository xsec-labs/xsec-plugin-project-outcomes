// Frontend checks that need no browser: one dependency-free file that reaches the host only through its
// request bridge, and a controller that can be created and disposed before anything is mounted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const frontend = join(dirname(fileURLToPath(import.meta.url)), "..", "com.xsec.desktop", "frontend", "index.js");
const source = readFileSync(frontend, "utf8");

test("the frontend is one file with no imports and no UI framework", () => {
  assert.doesNotMatch(source, /^\s*import\s/m);
  assert.doesNotMatch(source, /\brequire\(/);
  assert.doesNotMatch(source, /\b(react|preact)\b/i);
});

test("data reaches the frontend only through the host request bridge", () => {
  for (const api of ["fetch(", "XMLHttpRequest", "WebSocket", "EventSource", "sendBeacon", "eval(", "new Function"]) {
    assert.ok(!source.includes(api), `${api} is not allowed in the frontend`);
  }
});

test("activate returns a controller that can be disposed before it is mounted", async () => {
  const { activate } = await import(pathToFileURL(frontend).href);
  const controller = activate({
    apiVersion: 1,
    context: { tool: { kind: "project-outcomes" }, workspace: {} },
    request: async () => ({ items: [] }),
  });
  assert.deepEqual(Object.keys(controller).sort(), ["dispose", "mount", "update"]);
  assert.doesNotThrow(() => controller.dispose());
});

test("outcomeSource preserves full prefixed outcomeId and resolveOutcomeParams handles both prefixed and bare IDs", async () => {
  const { outcomeSource, resolveOutcomeParams } = await import(pathToFileURL(frontend).href);

  assert.deepEqual(
    outcomeSource({ mode: "interactive" }, { kind: "report", outcome_id: "report:R1", entity_id: "R1" }),
    { toolId: "report-detail", outcomeId: "report:R1", entityId: "R1" },
  );
  assert.deepEqual(
    outcomeSource({ mode: "interactive" }, { kind: "finding", entity_id: "F9" }),
    { toolId: "finding-detail", outcomeId: "finding:F9", entityId: "F9" },
  );
  assert.deepEqual(
    outcomeSource({ mode: "interactive" }, { kind: "task-conclusion", outcome_id: "task-conclusion:A1", assignment_id: "A1" }),
    { toolId: "task-detail", outcomeId: "task-conclusion:A1", entityId: "A1" },
  );
  assert.equal(
    outcomeSource({ mode: "observe" }, { kind: "task-conclusion", outcome_id: "task-conclusion:A1", assignment_id: "A1" }),
    undefined,
  );

  assert.deepEqual(
    resolveOutcomeParams({ tool: "report-detail", entityId: "report:R1" }),
    { outcomeId: "report:R1" },
  );
  assert.deepEqual(
    resolveOutcomeParams({ tool: "report-detail", entityId: "R1" }),
    { outcomeId: "report:R1", entityId: "R1", kind: "report", toolId: "report-detail" },
  );
  assert.deepEqual(
    resolveOutcomeParams({ tool: "task-detail", entityId: "A1" }),
    { outcomeId: "task-conclusion:A1", entityId: "A1", kind: "task-conclusion", toolId: "task-detail" },
  );
});

test("renderTaskBody formats integer percentage progress (0, 1, 75, 100) without multiplying by 100", async () => {
  const mod = await import("../com.xsec.desktop/frontend/index.js");
  const origDoc = globalThis.document;
  const origWin = globalThis.window;
  class Elem {
    constructor(tag) { this.tagName = tag; this.children = []; this.style = {}; this.attrs = {}; this._t = ""; }
    set textContent(v) { this._t = String(v ?? ""); this.children = []; }
    get textContent() { return this._t + this.children.map((c) => c.textContent ?? String(c)).join(""); }
    setAttribute(k, v) { this.attrs[k] = String(v); }
    append(...n) { this.children.push(...n); }
    replaceChildren(...n) { this.children = [...n]; this._t = ""; }
    addEventListener() {}
    removeEventListener() {}
    remove() {}
  }
  const findWidth = (el) => {
    if (el.style?.width) return el.style.width;
    for (const c of el.children ?? []) { const w = findWidth(c); if (w) return w; }
    return null;
  };
  globalThis.document = { createElement: (t) => new Elem(t), createElementNS: (_, t) => new Elem(t), createTextNode: (t) => ({ textContent: String(t) }), addEventListener() {}, removeEventListener() {} };
  globalThis.window = { setTimeout, clearTimeout, addEventListener() {}, removeEventListener() {} };
  try {
    for (const [input, want] of [[0, "0%"], [1, "1%"], [75, "75%"], [100, "100%"], [0.75, "75%"]]) {
      const root = new Elem("div");
      const ctx = { kind: "workspace-tool", tool: { id: "task-detail", kind: "task-detail", entityId: "task-conclusion:A1" }, workspace: { binding: { projectId: "p1" } } };
      const host = {
        apiVersion: 1, context: ctx, onTheme() { return { dispose() {} }; },
        async request() {
          const full = "中".repeat(700) + "结尾标记";
          return {
            outcome_id: "task-conclusion:A1", kind: "task-conclusion", status: "completed",
            summary: full.slice(0, 680) + "…",
            details: { id: "A1234567890", progress: input, run_id: "run-1", status: "completed", summary: full },
          };
        },
      };
      const ctrl = mod.activate(host);
      await ctrl.mount(root, ctx);
      await new Promise((r) => setTimeout(r, 20));
      assert.ok(root.textContent.includes(`进度 ${want}`), `input=${input}: got ${root.textContent}`);
      assert.equal(findWidth(root), want, `input=${input}: bar width mismatch`);
      assert.ok(root.textContent.includes("结尾标记"), `input=${input}: full details.summary tail missing`);
      ctrl.dispose();
    }
  } finally {
    globalThis.document = origDoc;
    globalThis.window = origWin;
  }
});
