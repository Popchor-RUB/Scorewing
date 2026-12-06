import type { PracticePart, PracticePartOptions, PresetId, SoundPreset } from "./model.ts";

export interface InstrumentRule {
  operator: "contains" | "matches" | "regex" | "visible" | "hidden";
  pattern?: string;
  foreground_sound?: PresetId | "musescore";
  background_sound?: PresetId | "musescore";
  create_track?: boolean;
  include_in_background?: boolean;
}

export type InstrumentDefaults = Pick<PracticePartOptions, "foreground_sound" | "background_sound" | "create_track" | "include_in_background">;

export const INSTRUMENT_RULES_KEY = "voiceweaver.instrument-rules.v1";

export const instrumentName = (part: PracticePart) => part.name || "Unnamed instrument";

export const isVisibilityMatch = (operator: InstrumentRule["operator"]): boolean =>
  operator === "visible" || operator === "hidden";

function isPresetId(value: unknown): value is PresetId {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const sound = value as Record<string, unknown>;
  return typeof sound.bank === "number" && Number.isInteger(sound.bank) && sound.bank >= 0 && sound.bank <= 65535 &&
    typeof sound.program === "number" && Number.isInteger(sound.program) && sound.program >= 0 && sound.program <= 255;
}

function isSound(value: unknown): value is PresetId | "musescore" {
  return value === "musescore" || isPresetId(value);
}

export function validateInstrumentRule(rule: InstrumentRule): { pattern?: string; actions?: string } {
  const errors: { pattern?: string; actions?: string } = {};
  if (!rule || typeof rule !== "object") return { pattern: "Enter a pattern.", actions: "Choose an action." };
  if (!["contains", "matches", "regex", "visible", "hidden"].includes(rule.operator)) {
    errors.pattern = "Choose a match type.";
  } else if (!isVisibilityMatch(rule.operator)) {
    if (typeof rule.pattern !== "string" || !rule.pattern.trim()) {
      errors.pattern = "Enter a pattern.";
    } else if (rule.operator === "regex") {
      try { new RegExp(rule.pattern, "i"); }
      catch { errors.pattern = "Enter a valid regular expression."; }
    }
  }
  const actions = [rule.foreground_sound, rule.background_sound, rule.create_track, rule.include_in_background];
  if (actions.every((action) => action === undefined)) {
    errors.actions = "Choose at least one action.";
  } else if ((rule.foreground_sound !== undefined && !isSound(rule.foreground_sound)) ||
    (rule.background_sound !== undefined && !isSound(rule.background_sound)) ||
    (rule.create_track !== undefined && typeof rule.create_track !== "boolean") ||
    (rule.include_in_background !== undefined && typeof rule.include_in_background !== "boolean")) {
    errors.actions = "Choose valid actions.";
  }
  return errors;
}

export function matchesInstrumentRule(rule: InstrumentRule, part: PracticePart): boolean {
  if (!rule) return false;
  if (rule.operator === "visible") return part.visible;
  if (rule.operator === "hidden") return !part.visible;
  if (typeof rule.pattern !== "string" || !rule.pattern.trim()) return false;
  const name = instrumentName(part);
  if (rule.operator === "regex") {
    try { return new RegExp(rule.pattern, "i").test(name); }
    catch { return false; }
  }
  const pattern = rule.pattern.trim().toLowerCase();
  const candidate = name.trim().toLowerCase();
  if (rule.operator === "contains") return candidate.includes(pattern);
  if (rule.operator === "matches") return candidate === pattern;
  return false;
}

export function readInstrumentRules(): InstrumentRule[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(INSTRUMENT_RULES_KEY) ?? "[]");
    if (!Array.isArray(stored)) return [];
    return stored.filter((rule): rule is InstrumentRule =>
      rule !== null && typeof rule === "object" && !Array.isArray(rule) &&
      Object.keys(validateInstrumentRule(rule as InstrumentRule)).length === 0);
  } catch {
    return [];
  }
}

export function saveInstrumentRules(rules: InstrumentRule[]): void {
  if (!Array.isArray(rules) || rules.some((rule) => Object.keys(validateInstrumentRule(rule)).length > 0)) return;
  try { localStorage.setItem(INSTRUMENT_RULES_KEY, JSON.stringify(rules)); }
  catch { /* Keep the current session usable when storage is unavailable. */ }
}

export function resolveInstrumentDefaults(
  part: PracticePart,
  rules: readonly InstrumentRule[],
  presets?: readonly SoundPreset[],
): InstrumentDefaults {
  let foreground: PresetId | "musescore" = "musescore";
  let background: PresetId | "musescore" = "musescore";
  let createTrack = part.visible;
  let includeInBackground = part.visible;
  for (const rule of rules) {
    if (!matchesInstrumentRule(rule, part)) continue;
    if (rule.foreground_sound !== undefined) foreground = rule.foreground_sound;
    if (rule.background_sound !== undefined) background = rule.background_sound;
    if (rule.create_track !== undefined) createTrack = rule.create_track;
    if (rule.include_in_background !== undefined) includeInBackground = rule.include_in_background;
  }
  const compatible = (sound: PresetId | null): sound is PresetId =>
    sound !== null && (presets === undefined || presets.some((preset) => preset.bank === sound.bank && preset.program === sound.program));
  const original = compatible(part.existing_preset) ? part.existing_preset : null;
  const resolveSound = (sound: PresetId | "musescore") =>
    sound !== "musescore" && compatible(sound) ? sound : original;
  return {
    foreground_sound: resolveSound(foreground),
    background_sound: resolveSound(background),
    create_track: createTrack,
    include_in_background: includeInBackground,
  };
}
