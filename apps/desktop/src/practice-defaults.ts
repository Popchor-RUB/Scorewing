import { validTempoPercent, type PracticeDefaults } from "./model.ts";

export const PRACTICE_DEFAULTS_KEY = "voiceweaver.practice-defaults.v1";

function validDefaults(value: unknown): PracticeDefaults {
  const defaults: PracticeDefaults = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaults;
  const stored = value as Record<string, unknown>;
  for (const [field, min, max] of [["background_reduction_db", 0, 60], ["metronome_db", -60, 0]] as const) {
    const level = stored[field];
    if (typeof level === "number" && Number.isFinite(level) && level >= min && level <= max) defaults[field] = level;
  }
  if (typeof stored.metronome_enabled === "boolean") defaults.metronome_enabled = stored.metronome_enabled;
  if (typeof stored.tempo_percent === "number" && validTempoPercent(stored.tempo_percent)) defaults.tempo_percent = stored.tempo_percent;
  return defaults;
}

export function readPracticeDefaults(): PracticeDefaults {
  try { return validDefaults(JSON.parse(localStorage.getItem(PRACTICE_DEFAULTS_KEY) ?? "{}")); }
  catch { return {}; }
}

export function savePracticeDefaults(defaults: PracticeDefaults): void {
  try { localStorage.setItem(PRACTICE_DEFAULTS_KEY, JSON.stringify(validDefaults(defaults))); }
  catch { /* Keep defaults for this session when storage is unavailable. */ }
}
