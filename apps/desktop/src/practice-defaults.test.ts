import assert from "node:assert/strict";
import test from "node:test";
import { newPractice } from "./model.ts";
import { PRACTICE_DEFAULTS_KEY, readPracticeDefaults, savePracticeDefaults } from "./practice-defaults.ts";

test("practice defaults persist mix settings, ignore legacy sounds, and tolerate unavailable storage", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  let stored: string | null = null;
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem(key: string) { assert.equal(key, PRACTICE_DEFAULTS_KEY); return stored; },
    setItem(key: string, value: string) { assert.equal(key, PRACTICE_DEFAULTS_KEY); stored = value; },
  } });
  try {
    assert.deepEqual(readPracticeDefaults(), {});
    const defaults = {
      background_reduction_db: 12, metronome_enabled: true, metronome_db: -15, tempo_percent: 150,
    };
    savePracticeDefaults(defaults);
    assert.deepEqual(readPracticeDefaults(), defaults);
    stored = JSON.stringify({ ...defaults, foreground_sound: { bank: 0, program: 0 }, background_sound: { bank: 1, program: 40 } });
    assert.deepEqual(readPracticeDefaults(), defaults);
    const options = newPractice([
      { key: "one", name: "One", visible: true, original_instruments: [], existing_preset: { bank: 0, program: 20 } },
      { key: "two", name: "Two", visible: false, original_instruments: [], existing_preset: null },
    ], readPracticeDefaults());
    assert.deepEqual(options.parts[0].foreground_sound, { bank: 0, program: 20 });
    assert.deepEqual(options.parts[0].background_sound, { bank: 0, program: 20 });
    assert.equal(options.parts[1].foreground_sound, null);
    assert.equal(options.parts[1].background_sound, null);
    assert.equal(options.parts[1].create_track, false, "defaults preserve score visibility");
    assert.equal(options.background_reduction_db, 12);
    assert.equal(options.metronome_db, -15);
    assert.equal(options.metronome_enabled, true);
    assert.equal(options.tempo_percent, 150);
    assert.equal(newPractice([]).tempo_percent, 100);
    for (const tempo of [0, 9, 301, 100.5, "100", null]) {
      stored = JSON.stringify({ tempo_percent: tempo, metronome_enabled: true });
      assert.deepEqual(readPracticeDefaults(), { metronome_enabled: true });
    }
    stored = JSON.stringify({ foreground_sound: { bank: -1, program: 0 }, background_sound: { bank: 0, program: 256 }, background_reduction_db: 61, metronome_enabled: "true", metronome_db: -61 });
    assert.deepEqual(readPracticeDefaults(), {});
    stored = JSON.stringify({ foreground_sound: { bank: 65535, program: 255, name: "Extra data" }, background_reduction_db: 0, metronome_db: 0, metronome_enabled: false });
    assert.deepEqual(readPracticeDefaults(), { background_reduction_db: 0, metronome_db: 0, metronome_enabled: false });
    for (const invalid of ["bad json", "null", "[]", "42"]) {
      stored = invalid;
      assert.deepEqual(readPracticeDefaults(), {});
    }
    Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("Storage blocked"); } });
    assert.deepEqual(readPracticeDefaults(), {});
    assert.doesNotThrow(() => savePracticeDefaults(defaults));
  } finally {
    if (original) Object.defineProperty(globalThis, "localStorage", original);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
});
