export interface SplitLane {
  voice: string;
  tone: number;
  fallback_voice: string | null;
  first_needed?: { measure: string; beat: string };
}

export interface SplitFallback extends Pick<SplitLane, "voice" | "tone" | "fallback_voice"> {
  part_id: string;
}
export interface SplitStaffName {
  part_id: string;
  voice: string;
  tone: number;
  name: string;
}

export interface Part {
  id: string;
  name: string;
  instrument_names: string[];
  voice_count: number;
  split_plans: Record<"chords" | "voices", SplitLane[]>;
  visible?: boolean;
  staff_count?: number;
  supported?: boolean;
}

export function isTransformable(part: Part): boolean {
  return part.supported !== false && (part.staff_count ?? 1) === 1;
}

export interface Inspection {
  id: string;
  path: string;
  name: string;
  parts: Part[];
  modified_ms?: number | null;
  error: string | null;
  format?: "musicxml" | "musescore";
  practice_parts?: PracticePart[];
  practice_sections?: PracticeSection[];
  warnings?: string[];
}

/** Infer direction using source metadata, before conversion changes any timestamps. */
export function orderScorePair(first: Inspection, second: Inspection): [Inspection, Inspection] {
  const marked = (score: Inspection) => /old|alt|outdated/i.test(score.name);
  if (marked(first) !== marked(second)) return marked(first) ? [first, second] : [second, first];
  const version = (name: string) => {
    const stem = name.replace(/\.[^.]+$/, "");
    if ([...stem.matchAll(/(?<![\da-z])v?(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?!\d)/gi)].length !== 1) return null;
    const matches = [...stem.matchAll(/(?<![\da-z])v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(?:-([\da-z-]+(?:\.[\da-z-]+)*))?(?:\+[\da-z-]+(?:\.[\da-z-]+)*)?(?![\da-z])/gi)];
    if (matches.length !== 1) return null;
    const [, core, prerelease] = matches[0];
    const pre = prerelease?.split(".") ?? [];
    if (pre.some((part) => /^\d+$/.test(part) && part.length > 1 && part.startsWith("0"))) return null;
    return { core: core.split(".").map(BigInt), pre };
  };
  const a = version(first.name), b = version(second.name);
  if (a && b) {
    const compare = (x: bigint | string, y: bigint | string) => x < y ? -1 : x > y ? 1 : 0;
    let direction = 0;
    for (let i = 0; i < 3 && !direction; i++) direction = compare(a.core[i], b.core[i]);
    if (!direction && (!a.pre.length || !b.pre.length)) direction = a.pre.length ? -1 : b.pre.length ? 1 : 0;
    for (let i = 0; !direction && i < Math.max(a.pre.length, b.pre.length); i++) {
      const x = a.pre[i], y = b.pre[i];
      if (x === undefined || y === undefined) { direction = x === undefined ? -1 : 1; break; }
      const xn = /^\d+$/.test(x), yn = /^\d+$/.test(y);
      direction = xn && yn ? compare(BigInt(x), BigInt(y)) : xn !== yn ? (xn ? -1 : 1) : compare(x, y);
    }
    if (direction) return direction < 0 ? [first, second] : [second, first];
  }
  if (first.modified_ms != null && second.modified_ms != null && first.modified_ms !== second.modified_ms)
    return first.modified_ms < second.modified_ms ? [first, second] : [second, first];
  return [first, second];
}

export interface PresetId { bank: number; program: number }
export interface SoundPreset extends PresetId { name: string }
export interface PracticePart {
  key: string;
  name: string;
  visible: boolean;
  original_instruments: string[];
  existing_preset: PresetId | null;
}
export interface PracticePartOptions {
  key: string;
  foreground_sound: PresetId | null;
  background_sound: PresetId | null;
  background_level_db?: number | null;
  include_in_background: boolean;
  create_track: boolean;
}
export interface PracticeSection {
  key: string;
  name: string;
  start_measure: number;
  end_measure: number;
}
export interface PracticeOptions {
  parts: PracticePartOptions[];
  include_whole_song: boolean;
  section_keys: string[];
  tempo_percent: number;
  background_reduction_db: number;
  metronome_enabled: boolean;
  metronome_db: number;
}
export type PracticeDefaults = Partial<Pick<PracticePartOptions, "foreground_sound" | "background_sound"> &
  Pick<PracticeOptions, "background_reduction_db" | "metronome_enabled" | "metronome_db" | "tempo_percent">>;
export interface PracticeConfig { executable: string | null; soundfont: string | null }
export interface PracticeEnvironment extends PracticeConfig {
  version: string | null;
  presets: SoundPreset[];
  error: string | null;
}
export interface PracticeResult {
  directory: string;
  temporary_directory?: string;
  completed: { key: string; name: string; path: string }[];
  error: string | null;
  cancelled: boolean;
}
export interface PracticeProgress { id: string; phase: "preparation" | "rendering"; stage: string; completed: number; running: number; total: number }
export type PracticeOutputChoice = "overwrite" | "clear" | "cancel";
export interface PracticeConflict {
  id: string;
  token: string;
  directory: string;
  conflicts: number;
  total: number;
  clear_error: string | null;
}

export function newPractice(parts: PracticePart[], defaults: PracticeDefaults = {}, sections: PracticeSection[] = []): PracticeOptions {
  return {
    include_whole_song: true,
    section_keys: sections.map((section) => section.key),
    tempo_percent: defaults.tempo_percent ?? 100,
    parts: parts.map((part) => ({
      key: part.key, foreground_sound: defaults.foreground_sound ?? part.existing_preset,
      background_sound: defaults.background_sound ?? part.existing_preset,
      include_in_background: part.visible, create_track: part.visible,
    })),
    background_reduction_db: defaults.background_reduction_db ?? 6,
    metronome_enabled: defaults.metronome_enabled ?? false,
    metronome_db: defaults.metronome_db ?? -6,
  };
}

export function practiceOptions(options: PracticeOptions, presets: SoundPreset[]): PracticeOptions {
  if (!validTempoPercent(options.tempo_percent))
    throw new Error("Tempo must be a whole number between 10 and 300%.");
  if (!options.include_whole_song && !options.section_keys.length)
    throw new Error("Choose the whole song or at least one rehearsal section.");
  if (!options.parts.some((part) => part.create_track))
    throw new Error("Choose at least one instrument to create a practice track.");
  if (!Number.isFinite(options.background_reduction_db) || !validBackgroundLevel(-options.background_reduction_db))
    throw new Error("Background level must be between −60 and 0 dB.");
  if (!Number.isFinite(options.metronome_db) || options.metronome_db < -60 || options.metronome_db > 0)
    throw new Error("Metronome level must be between −60 and 0 dB.");
  const valid = (sound: PresetId | null) => sound !== null && presets.some((preset) => preset.bank === sound.bank && preset.program === sound.program);
  for (const [index, part] of options.parts.entries()) {
    if (part.background_level_db != null && !validBackgroundLevel(part.background_level_db))
      throw new Error(`Background level for instrument ${index + 1} must be between −60 and 0 dB.`);
    if (part.create_track && !valid(part.foreground_sound))
      throw new Error(`Choose an MS Basic foreground sound for instrument ${index + 1}.`);
    if (part.include_in_background && !valid(part.background_sound))
      throw new Error(`Choose an MS Basic background sound for instrument ${index + 1}.`);
  }
  return structuredClone(options);
}

export function validBackgroundLevel(value: number): boolean {
  return Number.isFinite(value) && value >= -60 && value <= 0;
}

export function validTempoPercent(value: number): boolean {
  return Number.isInteger(value) && value >= 10 && value <= 300;
}

export type StemDirection = "up" | "down";

export interface DiffStaffSelection {
  part_id: string;
  staff: number;
}

export interface DiffOperation {
  kind: "diff";
  older_id: string;
  pairs: { older: DiffStaffSelection; newer: DiffStaffSelection }[];
}

export type Operation =
  | {
      kind: "split";
      part_ids: string[];
      mode: "chords" | "voices";
      fallbacks: SplitFallback[];
      staff_names?: SplitStaffName[];
      insert_fallback_slurs: boolean;
    }
  | { kind: "merge"; groups: string[][]; stems: StemDirection[][] };

export interface Arrangement {
  kind: "split" | "merge" | "practice" | "diff";
  mode: "chords" | "voices";
  selected: Set<string>;
  selections: Partial<Record<"split" | "merge", Set<string>>>;
  groups: string[][];
  stems: Map<string, StemDirection>;
  fallbacks: Record<"chords" | "voices", Map<string, string | null>>;
  staffNames: Record<"chords" | "voices", Map<string, string>>;
  insertFallbackSlurs: boolean;
}

export function newArrangement(): Arrangement {
  return {
    kind: "split",
    mode: "chords",
    selected: new Set(),
    selections: {},
    groups: [],
    stems: new Map(),
    fallbacks: { chords: new Map(), voices: new Map() },
    staffNames: { chords: new Map(), voices: new Map() },
    insertFallbackSlurs: true,
  };
}

export function chooseArrangementTool(arrangement: Arrangement, kind: Arrangement["kind"], parts: Part[]): void {
  const previous = arrangement.kind;
  if (previous === "split" || previous === "merge") {
    if (arrangement.selections[previous]) arrangement.selections[previous] = arrangement.selected;
  }
  arrangement.kind = kind;
  if (kind === "split" || kind === "merge") {
    arrangement.selected = arrangement.selections[kind] ?? new Set(parts
      .filter((part) => kind === "split" && part.visible !== false && isTransformable(part))
      .map((part) => part.id));
    arrangement.selections[kind] = arrangement.selected;
  }
}

export function stemDirection(
  arrangement: Arrangement,
  part: string,
  index: number,
): StemDirection {
  return arrangement.stems.get(part) ?? (index % 2 === 0 ? "up" : "down");
}

function splitLaneKey(part: string, lane: SplitLane): string {
  return JSON.stringify([part, lane.voice, lane.tone]);
}

export function fallbackVoice(
  arrangement: Arrangement,
  part: string,
  lane: SplitLane,
): string | null {
  const key = splitLaneKey(part, lane);
  const choices = arrangement.fallbacks[arrangement.mode];
  return choices.has(key) ? choices.get(key)! : lane.fallback_voice;
}

export function setFallbackVoice(
  arrangement: Arrangement,
  part: string,
  lane: SplitLane,
  voice: string | null,
): void {
  arrangement.fallbacks[arrangement.mode].set(splitLaneKey(part, lane), voice);
}

export function staffName(arrangement: Arrangement, part: string, lane: SplitLane): string {
  return arrangement.staffNames[arrangement.mode].get(splitLaneKey(part, lane)) ?? "";
}

export function setStaffName(arrangement: Arrangement, part: string, lane: SplitLane, name: string): void {
  arrangement.staffNames[arrangement.mode].set(splitLaneKey(part, lane), name);
}

export function addGroup(
  arrangement: Arrangement,
  parts: Part[],
): string | null {
  const assigned = new Set(arrangement.groups.flat());
  const ids = parts
    .filter((p) => arrangement.selected.has(p.id))
    .map((p) => p.id);
  if (parts.some((part) => arrangement.selected.has(part.id) && !isTransformable(part)))
    return "Multi-staff or unsupported instruments cannot be merged.";
  if (ids.length < 2)
    return "Select at least two instruments to create a merge group.";
  if (ids.some((id) => assigned.has(id)))
    return "An instrument can belong to only one merge group.";
  arrangement.groups.push(ids);
  arrangement.selected.clear();
  return null;
}

export function movePart(group: string[], index: number, offset: -1 | 1): void {
  const next = index + offset;
  if (index < 0 || index >= group.length || next < 0 || next >= group.length)
    return;
  [group[index], group[next]] = [group[next], group[index]];
}

export function operation(arrangement: Arrangement, parts: Part[]): Operation {
  if (arrangement.kind === "practice")
    throw new Error("Use practice track export for MuseScore files.");
  if (arrangement.kind === "diff")
    throw new Error("Use staff matching to compare score versions.");
  const known = new Set(parts.map((part) => part.id));
  const unsupported = new Set(parts.filter((part) => !isTransformable(part)).map((part) => part.id));
  if (arrangement.kind === "split") {
    const selected = parts.filter((part) => arrangement.selected.has(part.id));
    const part_ids = selected.map((part) => part.id);
    if (!part_ids.length)
      throw new Error("Select at least one instrument to split.");
    if (part_ids.some((id) => unsupported.has(id)))
      throw new Error("Multi-staff or unsupported instruments cannot be split.");
    const fallbacks = selected.flatMap((part) =>
      part.split_plans[arrangement.mode].map((lane) => ({
        part_id: part.id,
        voice: lane.voice,
        tone: lane.tone,
        fallback_voice: fallbackVoice(arrangement, part.id, lane),
      })),
    );
    const staff_names = selected.flatMap((part) =>
      part.split_plans[arrangement.mode].flatMap((lane) => {
        const name = staffName(arrangement, part.id, lane).trim();
        return name ? [{ part_id: part.id, voice: lane.voice, tone: lane.tone, name }] : [];
      }),
    );
    return {
      kind: "split", part_ids, mode: arrangement.mode, fallbacks,
      ...(staff_names.length ? { staff_names } : {}),
      insert_fallback_slurs: arrangement.insertFallbackSlurs,
    };
  }
  if (!arrangement.groups.length)
    throw new Error("Create at least one merge group.");
  const used = new Set<string>();
  for (const group of arrangement.groups) {
    if (group.length < 2)
      throw new Error("Each merge group needs at least two instruments.");
    for (const id of group) {
      if (unsupported.has(id))
        throw new Error("Multi-staff or unsupported instruments cannot be merged.");
      if (!known.has(id) || used.has(id))
        throw new Error(
          "Merge groups must contain distinct instruments from this score.",
        );
      used.add(id);
    }
  }
  return {
    kind: "merge",
    groups: arrangement.groups.map((group) => [...group]),
    stems: arrangement.groups.map((group) =>
      group.map((id, index) => stemDirection(arrangement, id, index)),
    ),
  };
}
