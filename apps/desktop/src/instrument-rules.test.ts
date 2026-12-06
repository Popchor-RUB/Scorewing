import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import {
  INSTRUMENT_RULES_KEY, isVisibilityMatch, matchesInstrumentRule, readInstrumentRules, resolveInstrumentDefaults,
  saveInstrumentRules, validateInstrumentRule, type InstrumentRule,
} from "./instrument-rules.ts";
import { newPractice, type PracticePart } from "./model.ts";
import { PRACTICE_DEFAULTS_KEY, readPracticeDefaults, savePracticeDefaults } from "./practice-defaults.ts";

const original = { bank: 0, program: 1 };
const replacement = { bank: 0, program: 2 };
const part: PracticePart = { key: "p", name: "  French Horn  ", visible: true, original_instruments: [], existing_preset: original };
const rules: InstrumentRule[] = [
  { operator: "contains", pattern: "horn", foreground_sound: replacement, create_track: false },
  { operator: "matches", pattern: " french horn ", background_sound: replacement, include_in_background: false },
  { operator: "regex", pattern: "horn\\s*$", foreground_sound: "musescore" },
];
const savedStorage = globalThis.localStorage;
const data = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  configurable: true,
  value: { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => data.set(key, value) },
});
afterEach(() => data.clear());
process.on("exit", () => Object.defineProperty(globalThis, "localStorage", { configurable: true, value: savedStorage }));

test("matching supports draft previews, case folding, whitespace and invalid regexes", () => {
  assert.equal(matchesInstrumentRule({ operator: "contains", pattern: " HORN " }, part), true);
  assert.equal(matchesInstrumentRule({ operator: "matches", pattern: "french horn" }, part), true);
  assert.equal(matchesInstrumentRule({ operator: "regex", pattern: "^\\s*french" }, part), true);
  assert.equal(matchesInstrumentRule({ operator: "regex", pattern: "[" }, part), false);
  assert.equal(matchesInstrumentRule({ operator: "matches", pattern: "Unnamed instrument" }, { ...part, name: "" }), true);
  assert.ok(validateInstrumentRule({ operator: "regex", pattern: "[" }).pattern);
  assert.ok(validateInstrumentRule({ operator: "contains", pattern: "horn" }).actions);
});

test("visibility matches score visibility and requires an action but no pattern", () => {
  const hidden = { ...part, visible: false };
  assert.equal(isVisibilityMatch("visible"), true);
  assert.equal(isVisibilityMatch("hidden"), true);
  assert.equal(isVisibilityMatch("contains"), false);
  assert.equal(matchesInstrumentRule({ operator: "visible" }, part), true);
  assert.equal(matchesInstrumentRule({ operator: "visible" }, hidden), false);
  assert.equal(matchesInstrumentRule({ operator: "hidden" }, part), false);
  assert.equal(matchesInstrumentRule({ operator: "hidden" }, hidden), true);
  assert.deepEqual(validateInstrumentRule({ operator: "visible", create_track: false }), {});
  assert.deepEqual(validateInstrumentRule({ operator: "hidden", include_in_background: true }), {});
  assert.ok(validateInstrumentRule({ operator: "visible" }).actions);
  assert.ok(validateInstrumentRule({ operator: "hidden" }).actions);
  assert.ok(validateInstrumentRule({ operator: "contains", create_track: true }).pattern);
});

test("name and visibility rules apply in order per action", () => {
  const mixed: InstrumentRule[] = [
    { operator: "contains", pattern: "horn", create_track: false, include_in_background: false },
    { operator: "visible", create_track: true },
    { operator: "hidden", include_in_background: true },
  ];
  assert.deepEqual(resolveInstrumentDefaults(part, mixed), {
    foreground_sound: original, background_sound: original, create_track: true, include_in_background: false,
  });
  assert.deepEqual(resolveInstrumentDefaults({ ...part, visible: false }, mixed), {
    foreground_sound: original, background_sound: original, create_track: false, include_in_background: true,
  });
  assert.equal(resolveInstrumentDefaults(part, [mixed[1], mixed[0]]).create_track, false);
});

test("visibility and legacy name rules survive storage together", () => {
  const mixed: InstrumentRule[] = [rules[0], { operator: "visible", create_track: true }, { operator: "hidden", create_track: false }];
  saveInstrumentRules(mixed);
  assert.deepEqual(readInstrumentRules(), mixed);
});

test("last matching action wins independently, including false and MuseScore reset", () => {
  assert.deepEqual(resolveInstrumentDefaults(part, rules), {
    foreground_sound: original, background_sound: replacement, create_track: false, include_in_background: false,
  });
  assert.deepEqual(newPractice([part], {}, [], rules).parts[0], {
    key: "p", foreground_sound: original, background_sound: replacement, create_track: false, include_in_background: false,
  });
});

test("catalog availability controls compatibility and fallback", () => {
  assert.deepEqual(resolveInstrumentDefaults(part, rules, [{ ...original, name: "Original" }]).background_sound, original);
  assert.equal(resolveInstrumentDefaults(part, rules, []).foreground_sound, null);
  assert.equal(resolveInstrumentDefaults(part, rules, []).background_sound, null);
  assert.deepEqual(resolveInstrumentDefaults(part, rules, [{ ...replacement, name: "Replacement" }]).background_sound, replacement);
  assert.equal(resolveInstrumentDefaults({ ...part, visible: false }, []).create_track, false);
});

test("storage retains valid records and refuses invalid saves", () => {
  data.set(INSTRUMENT_RULES_KEY, JSON.stringify([rules[0], null, { operator: "regex", pattern: "[" }, rules[1]]));
  assert.deepEqual(readInstrumentRules(), [rules[0], rules[1]]);
  const before = data.get(INSTRUMENT_RULES_KEY);
  saveInstrumentRules([rules[0], { operator: "contains", pattern: "" }]);
  assert.equal(data.get(INSTRUMENT_RULES_KEY), before);
  saveInstrumentRules(rules);
  assert.deepEqual(readInstrumentRules(), rules);
  data.set(INSTRUMENT_RULES_KEY, "{");
  assert.deepEqual(readInstrumentRules(), []);
});

test("legacy global sounds are ignored and stripped while other defaults survive", () => {
  data.set(PRACTICE_DEFAULTS_KEY, JSON.stringify({ foreground_sound: original, background_sound: replacement, tempo_percent: 110, metronome_enabled: false }));
  const defaults = readPracticeDefaults();
  assert.deepEqual(defaults, { tempo_percent: 110, metronome_enabled: false });
  savePracticeDefaults(defaults);
  assert.deepEqual(JSON.parse(data.get(PRACTICE_DEFAULTS_KEY)!), defaults);
});
