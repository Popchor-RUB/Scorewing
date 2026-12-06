import assert from "node:assert/strict";
import test from "node:test";
import { mountTestApp } from "./test-support.ts";

test("standalone rules editor keeps its draft across updates and save failures", async () => {
  const calls: { command: string; args: Record<string, unknown> }[] = [];
  let rejectSave = false;
  const initial = { rules: [{ operator: "contains", pattern: "Piano", create_track: true }] };
  const app = await mountTestApp((command, args) => {
    calls.push({ command, args });
    if (command === "save_instrument_rules" && rejectSave) throw new Error("Native unavailable");
  }, {
    entry: "/src/instrument-rules-window.tsx",
    initialize: (browser) => Object.assign(browser, { __SCOREWING_INSTRUMENT_RULES_STATE__: initial }),
  });
  try {
    assert.equal(calls[0]?.command, "instrument_rules_ready", "request the latest preview after subscribing");
    await app.input("#instrument-rule-pattern-0", "Violin");
    await app.event("instrument-rules-state", { ...initial, catalog: [] });
    assert.equal(app.find<HTMLInputElement>("#instrument-rule-pattern-0").value, "Violin");
    const save = () => Array.from(app.document.querySelectorAll("button")).find((button) => button.textContent === "Save rules")!;
    await app.click(".instrument-rules-footer button:last-child");
    assert.equal(save().disabled, true);
    assert.deepEqual(calls.at(-1), {
      command: "save_instrument_rules",
      args: { rules: [{ operator: "contains", pattern: "Violin", create_track: true }] },
    });
    await app.event("instrument-rules-state", { ...initial, saveError: "Storage failed" });
    assert.match(app.find('[role="alert"]').textContent!, /Storage failed/);
    await app.event("instrument-rules-state", { ...initial, catalog: [] });
    assert.match(app.find('[role="alert"]').textContent!, /Storage failed/, "a preview refresh does not dismiss a save failure");
    assert.equal(app.find<HTMLInputElement>("#instrument-rule-pattern-0").value, "Violin");
    assert.equal(save().disabled, false);
    await app.input("#instrument-rule-pattern-0", "Viola");
    assert.equal(app.document.querySelector('[role="alert"]'), null);
    rejectSave = true;
    await app.click(".instrument-rules-footer button:last-child");
    assert.match(app.find('[role="alert"]').textContent!, /Native unavailable/);
    assert.equal(save().disabled, false);
    assert.equal(app.find<HTMLInputElement>("#instrument-rule-pattern-0").value, "Viola");
    await app.click(".instrument-rules-footer button:first-child");
    assert.equal(calls.at(-1)?.command, "close_instrument_rules");
  } finally { await app.close(); }
});
