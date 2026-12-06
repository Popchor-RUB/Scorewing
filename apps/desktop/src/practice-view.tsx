import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ListFilterIcon, RotateCcwIcon, SlidersHorizontalIcon } from "lucide-react";
import { Button } from "./components/ui/button.tsx";
import { Checkbox } from "./components/ui/checkbox.tsx";
import { Input } from "./components/ui/input.tsx";
import { InputGroup, InputGroupAddon, InputGroupInput, InputGroupText } from "./components/ui/input-group.tsx";
import { Field, FieldError, FieldGroup, FieldLabel } from "./components/ui/field.tsx";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./components/ui/dialog.tsx";
import type {
  PracticeConfig, PracticeDefaults, PracticeEnvironment, PracticeOptions, PracticePart,
  PracticeResult, PracticeSection,
} from "./model.ts";
import { SoundPicker } from "./sound-picker.tsx";
import { validBackgroundLevel, validTempoPercent } from "./model.ts";
import { instrumentName, type InstrumentDefaults } from "./instrument-rules.ts";

export type InstrumentChange = Partial<InstrumentDefaults>;

export interface PracticeViewProps {
  parts: PracticePart[];
  sections: PracticeSection[];
  options: PracticeOptions;
  defaults: PracticeDefaults;
  instrumentOverrides?: ReadonlyMap<string, InstrumentChange>;
  onOpenRules: () => void;
  onInstrumentChange: (index: number, change: InstrumentChange) => void;
  onInstrumentReset: (index: number) => void;
  onSetLevelDefault: (field: "background_reduction_db" | "metronome_db") => void;
  config: PracticeConfig;
  environment: PracticeEnvironment | null;
  checking: boolean;
  busy: boolean;
  rendering: boolean;
  result?: PracticeResult;
  onOptionsChange: () => void;
  onConfigChange: (kind: keyof PracticeConfig, value: string) => void;
  onBrowse: (kind: keyof PracticeConfig) => void;
  onDetect: () => void;
  onExport: () => void;
  onDebugExport: () => void;
}

function RendererPath({ kind, value, placeholder, disabled, onChange, onBrowse }: {
  kind: keyof PracticeConfig;
  value: string | null;
  placeholder: string;
  disabled: boolean;
  onChange: PracticeViewProps["onConfigChange"];
  onBrowse: PracticeViewProps["onBrowse"];
}) {
  const [draft, setDraft] = useState(value ?? "");
  const label = kind === "executable" ? "MuseScore executable" : "MS Basic SoundFont";
  useEffect(() => { setDraft(value ?? ""); }, [value]);
  return <div className="path-row flex items-end gap-3">
    <Field className="practice-path min-w-0 flex-1" data-disabled={disabled}>
      <FieldLabel htmlFor={`renderer-${kind}`}>{label}</FieldLabel>
      <Input id={`renderer-${kind}`} value={draft} disabled={disabled} placeholder={placeholder} onChange={(event) => setDraft(event.target.value)}
        onBlur={() => { if (draft !== (value ?? "")) onChange(kind, draft); }} />
    </Field>
    <Button variant="outline" disabled={disabled} aria-label={`Browse ${label}`} data-action="practice-browse" data-kind={kind} onClick={() => onBrowse(kind)}>Browse</Button>
  </div>;
}

function PracticeResults({ result }: { result: PracticeResult }) {
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  async function openFolder() {
    if (opening) return;
    setOpening(true); setError("");
    try { await invoke("open_practice_export_folder", { directory: result.directory }); }
    catch (error) { setError(`Could not open the folder: ${String(error)}`); }
    finally { setOpening(false); }
  }
  return <section className="practice-results" aria-label="Practice track results">
    <h3>{result.cancelled ? "Rendering cancelled" : result.error ? "Rendering stopped" : "Practice tracks created"}</h3>
    {result.error && <p className="text-danger" role="alert">{result.error}</p>}
    <p>{result.completed.length} completed {result.completed.length === 1 ? "track was" : "tracks were"} saved and {result.completed.length === 1 ? "is" : "are"} available.</p>
    <p className="muted wrap-anywhere">{result.directory}</p>
    <ul className="practice-result-files">{result.completed.map((track) => <li className="wrap-anywhere" key={track.key}><strong>{track.name}</strong><p className="muted">{track.path}</p></li>)}</ul>
    <Button variant="outline" disabled={opening} data-action="practice-partial-open-folder" onClick={() => void openFolder()}>{opening ? "Opening…" : "Open folder"}</Button>
    {error && <p role="alert" className="text-danger">{error}</p>}
  </section>;
}

function BackgroundLevel({ value, inherited, disabled, label, index, onChange }: {
  value: number | null | undefined;
  inherited: number;
  disabled: boolean;
  label: string;
  index: number;
  onChange: (value: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = value != null && !validBackgroundLevel(value);
  const level = value ?? inherited;
  const display = draft ?? (validBackgroundLevel(level) ? String(level) : "");
  return <Field className="practice-background-level" data-disabled={disabled} data-invalid={invalid}>
    <FieldLabel className="sr-only" htmlFor={`background-level-${index}`}>Background level (dB) · {label}</FieldLabel>
    <InputGroup className={value == null && draft === null ? "practice-background-level-inherited" : undefined}>
      <InputGroupInput id={`background-level-${index}`} type="text" inputMode="decimal" value={display} disabled={disabled}
        aria-invalid={invalid} aria-describedby={invalid ? `background-level-error-${index}` : undefined}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          const text = event.target.value;
          const trimmed = text.trim();
          setDraft(text);
          if (!trimmed) {
            onChange(null);
            return;
          }
          onChange(/^-?(?:\d+\.?\d*|\.\d+)$/.test(trimmed) ? Number(trimmed) : NaN);
        }}
        onBlur={() => { if (!invalid) setDraft(null); }} />
      <InputGroupAddon align="inline-end"><InputGroupText>dB</InputGroupText></InputGroupAddon>
    </InputGroup>
    {invalid && <FieldError id={`background-level-error-${index}`}>Level must be between −60 and 0 dB.</FieldError>}
  </Field>;
}

export function InstrumentRulesButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return <Button variant="outline" data-action="instrument-rules" disabled={disabled} onClick={onClick}>
    <ListFilterIcon data-icon="inline-start" /> Instrument Rules
  </Button>;
}

export function PracticeView({
  parts, sections, options, defaults, instrumentOverrides, onOpenRules, onInstrumentChange, onInstrumentReset,
  onSetLevelDefault, config, environment, checking, busy, rendering,
  result, onOptionsChange, onConfigChange, onBrowse, onDetect, onExport, onDebugExport,
}: PracticeViewProps) {
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 900px)").matches);
  const [mixOpen, setMixOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const mixButton = useRef<HTMLButtonElement>(null);
  const rendererButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 900px)");
    const update = () => setCompact(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  const disabled = busy || checking;
  const rendererReady = !!(environment?.executable && environment.soundfont && environment.version && !environment.error);
  const instrumentsDisabled = disabled || !rendererReady;
  const trackCount = options.parts.filter((part) => part.create_track).length;
  const rangeCount = Number(options.include_whole_song) + options.section_keys.length;
  const backgroundLevel = -options.background_reduction_db;
  const backgroundInvalid = !validBackgroundLevel(backgroundLevel);
  const metronomeInvalid = !Number.isFinite(options.metronome_db) || options.metronome_db < -60 || options.metronome_db > 0;
  const tempoInvalid = !validTempoPercent(options.tempo_percent);
  const mix = <div className="practice-mix-controls flex flex-col gap-5">
    <div><h3>Practice mix</h3><p className="flex justify-between muted"><span>Foreground</span><span>0 dB</span></p></div>
    <FieldGroup>
      <Field data-disabled={busy} data-invalid={backgroundInvalid}>
        <FieldLabel id="background-reduction-label" htmlFor="background-reduction">Background level (dB)</FieldLabel>
        <Input id="background-reduction" aria-labelledby="background-reduction-label" aria-invalid={backgroundInvalid} aria-describedby={backgroundInvalid ? "background-reduction-error" : undefined} type="number" min={-60} max={0} step={1} disabled={busy}
          value={Number.isFinite(backgroundLevel) ? backgroundLevel : ""}
          onChange={(event) => { options.background_reduction_db = -event.target.valueAsNumber; onOptionsChange(); }} />
        {!backgroundInvalid && options.background_reduction_db !== (defaults.background_reduction_db ?? 6) &&
          <Button variant="ghost" size="sm" disabled={busy} aria-label="Set default background level" onClick={() => onSetLevelDefault("background_reduction_db")}>Set Default</Button>}
        {backgroundInvalid && <FieldError id="background-reduction-error">Background level must be between −60 and 0 dB.</FieldError>}
      </Field>
      <Field orientation="horizontal" data-disabled={busy}><Checkbox id="practice-metronome" checked={options.metronome_enabled} disabled={busy}
        onCheckedChange={(value) => { options.metronome_enabled = value; onOptionsChange(); }} /><FieldLabel htmlFor="practice-metronome">Enable metronome</FieldLabel></Field>
      <Field data-disabled={busy || !options.metronome_enabled} data-invalid={metronomeInvalid}>
        <FieldLabel id="metronome-level-label" htmlFor="metronome-level">Metronome level (dB)</FieldLabel>
        <Input id="metronome-level" aria-labelledby="metronome-level-label" aria-invalid={metronomeInvalid} aria-describedby={metronomeInvalid ? "metronome-level-error" : undefined} type="number" min={-60} max={0} step={1} disabled={busy || !options.metronome_enabled}
          value={Number.isFinite(options.metronome_db) ? options.metronome_db : ""}
          onChange={(event) => { options.metronome_db = event.target.valueAsNumber; onOptionsChange(); }} />
        {Number.isFinite(options.metronome_db) && options.metronome_db !== (defaults.metronome_db ?? -6) &&
          <Button variant="ghost" size="sm" disabled={busy || !options.metronome_enabled} aria-label="Set default metronome level" onClick={() => onSetLevelDefault("metronome_db")}>Set Default</Button>}
        {metronomeInvalid && <FieldError id="metronome-level-error">Metronome level must be between −60 and 0 dB.</FieldError>}
      </Field>
    </FieldGroup>
    <p className="muted">Foreground stays at 0 dB. Background instruments are reduced by this amount. Uses MuseScore’s built-in metronome. No count-in is added.</p>
    <section className="practice-environment" aria-label="MuseScore renderer">
      <h3>MuseScore settings</h3>
      {checking ? <p role="status">Checking MuseScore…</p> : rendererReady
        ? <p className="text-success" role="status">Found and using MuseScore Version {environment!.version}</p>
        : <p className="text-danger" role="alert"><span aria-hidden="true">⚠ </span>MuseScore setup needs attention. Open settings.</p>}
      <Button ref={rendererButton} variant="outline" aria-label="MuseScore settings" data-action="practice-settings" disabled={busy}
        onClick={() => { setMixOpen(false); setSettingsOpen(true); }}>Configure renderer and sounds</Button>
      <p className="muted">Keep MuseScore closed while rendering.</p>
    </section>
  </div>;

  return <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
    <div className="practice-view workspace-view">
      <div className="workspace-layout practice-layout">
        <section className="workspace-pane ranges-pane" aria-label="Practice ranges">
          <header className="pane-header"><h2>Ranges</h2>
            <div className="pane-selection-actions">
              <Button variant="ghost" size="sm" disabled={disabled} data-action="practice-select-all"
                onClick={() => { options.include_whole_song = true; options.section_keys = sections.map((section) => section.key); onOptionsChange(); }}>Select all</Button>
              <span aria-hidden="true">·</span>
              <Button variant="ghost" size="sm" disabled={disabled} data-action="practice-clear-all"
                onClick={() => { options.include_whole_song = false; options.section_keys = []; onOptionsChange(); }}>Clear</Button>
            </div>
          </header>
          <div className="pane-body flex flex-col gap-5">
            <label className="checkbox-row" data-action="practice-whole-song"><Checkbox checked={options.include_whole_song} disabled={disabled}
              onCheckedChange={(selected) => { options.include_whole_song = selected; onOptionsChange(); }} />Whole song</label>
            <h3>Rehearsal sections</h3>
            {sections.map((section) => <label className="checkbox-row" key={section.key} data-section-key={section.key}>
              <Checkbox checked={options.section_keys.includes(section.key)} disabled={disabled} onCheckedChange={(selected) => {
                options.section_keys = selected ? [...options.section_keys, section.key] : options.section_keys.filter((key) => key !== section.key); onOptionsChange();
              }} /><span>{section.name}<small className="muted block">Measures {section.start_measure}–{section.end_measure}</small></span>
            </label>)}
            <p className="muted">{sections.length
              ? "Sections start on the first playback arrival at their mark, follow repeats and jumps, and include up to two played measures after leaving the displayed range. Each range has its own output folder."
              : "No rehearsal marks found. Whole-song export is available."}</p>
            {!options.include_whole_song && !options.section_keys.length && <p className="text-danger" role="alert">Choose the whole song or at least one rehearsal section.</p>}
          </div>
        </section>

        <section className="workspace-pane instruments-pane" aria-label="Practice instruments">
          <header className="pane-header practice-instruments-header">
            <h2>Instruments</h2>
            <span className="muted practice-track-count">{trackCount} tracks enabled</span>
            <div className="practice-instruments-actions">
              {compact && <Button ref={mixButton} className="practice-compact-settings" variant="outline" disabled={busy} onClick={() => setMixOpen(true)}>
                <SlidersHorizontalIcon data-icon="inline-start" /> Mix &amp; renderer
              </Button>}
              <InstrumentRulesButton disabled={busy} onClick={onOpenRules} />
            </div>
            <p className="muted practice-instruments-explanation">Check Create practice track for one MP3 per selected range.<br />Muted dB fields follow the global background level. Clear an override to reset.</p>
          </header>
          <div className="pane-body practice-parts">
            {[true, false].map((visible) => {
              const group = parts.map((part, index) => ({ part, index })).filter(({ part }) => part.visible === visible);
              const groupId = `practice-${visible ? "visible" : "hidden"}-instruments`;
              return group.length > 0 && <section className="practice-visibility-group" key={groupId} aria-labelledby={groupId}>
                <h3 className="instrument-visibility-heading" id={groupId}>{visible ? "Visible instruments" : "Hidden instruments"}</h3>
                {group.map(({ part, index }) => {
                  const setting = options.parts[index];
                   const label = instrumentName(part);
                   return <section className="practice-part" key={part.key} role="group" aria-labelledby={`practice-part-${index}`}>
                     <div className="practice-part-header">
                       <h4 className="practice-part-heading" id={`practice-part-${index}`} tabIndex={-1}>{label}</h4>
                       {instrumentOverrides?.has(part.key) && <Button className="practice-part-reset" variant="ghost" size="sm" disabled={busy}
                         aria-label={`Reset instrument defaults · ${label}, instrument ${index + 1}`}
                         onClick={(event) => {
                           event.currentTarget.parentElement?.querySelector("h4")?.focus();
                           onInstrumentReset(index);
                         }}>
                         <RotateCcwIcon data-icon="inline-start" /> Reset instrument defaults
                       </Button>}
                     </div>
                    <div className="practice-sound-row">
                      <label className="checkbox-row practice-track-choice" data-practice-index={index} data-practice-field="create_track">
                         <Checkbox checked={setting.create_track} disabled={instrumentsDisabled} onCheckedChange={(value) => onInstrumentChange(index, { create_track: value })} />
                        Create practice track<span className="sr-only"> · {label}</span>
                      </label>
                      <SoundPicker id={`foreground_sound-${index}`} label="Foreground Instrument"
                          aria-label={`${label}, instrument ${index + 1}`}
                          presets={environment?.presets ?? []} value={setting.foreground_sound} isDisabled={instrumentsDisabled || !setting.create_track}
                           onChange={(value) => onInstrumentChange(index, { foreground_sound: value })} />
                    </div>
                    <div className="practice-sound-row">
                      <label className="checkbox-row" data-practice-index={index} data-practice-field="include_in_background"><Checkbox checked={setting.include_in_background} disabled={instrumentsDisabled}
                         onCheckedChange={(value) => onInstrumentChange(index, { include_in_background: value })} />Include in background<span className="sr-only"> · {label}</span></label>
                      <SoundPicker id={`background_sound-${index}`} label="Background Instrument"
                          aria-label={`${label}, instrument ${index + 1}`}
                          presets={environment?.presets ?? []} value={setting.background_sound} isDisabled={instrumentsDisabled || !setting.include_in_background}
                          trailingControl={<BackgroundLevel label={`${label}, instrument ${index + 1}`} index={index} value={setting.background_level_db}
                            inherited={backgroundLevel} disabled={instrumentsDisabled || !setting.include_in_background}
                            onChange={(value) => { setting.background_level_db = value; onOptionsChange(); }} />}
                           onChange={(value) => onInstrumentChange(index, { background_sound: value })} />
                    </div>
                  </section>;
                })}
              </section>;
            })}
            {result && <PracticeResults key={result.directory} result={result} />}
          </div>
        </section>

        {!compact && <aside className="workspace-pane practice-mix" aria-label="Practice mix"><div className="pane-body">{mix}</div></aside>}
      </div>
      <footer className="workspace-footer"><p className="muted">{trackCount} instruments · {rangeCount} ranges<span className="sr-only"> · 192 kbps MP3 · Source score stays intact</span></p>
        <div className="practice-footer-actions">
          <Field className="practice-tempo" data-invalid={tempoInvalid} data-disabled={busy}>
            <div className="practice-tempo-row">
              <FieldLabel htmlFor="practice-tempo">Tempo</FieldLabel>
              <InputGroup>
                <InputGroupInput id="practice-tempo" type="number" min={10} max={300} step={1} disabled={busy}
                  aria-invalid={tempoInvalid} aria-describedby={tempoInvalid ? "practice-tempo-error" : undefined}
                  value={Number.isFinite(options.tempo_percent) ? options.tempo_percent : ""}
                  onChange={(event) => { options.tempo_percent = event.target.valueAsNumber; onOptionsChange(); }} />
                <InputGroupAddon align="inline-end"><InputGroupText>%</InputGroupText></InputGroupAddon>
              </InputGroup>
              <Button variant="ghost" size="sm" data-action="practice-tempo-reset" disabled={busy || options.tempo_percent === 100}
                onClick={() => { options.tempo_percent = 100; onOptionsChange(); }}>Reset to 100%</Button>
            </div>
            {tempoInvalid && <FieldError id="practice-tempo-error">Enter a whole number from 10 to 300%.</FieldError>}
          </Field>
          <Button disabled={instrumentsDisabled || tempoInvalid} data-action="practice-export" onClick={onExport}
            onContextMenu={(event) => {
              event.preventDefault();
              if (!instrumentsDisabled && !tempoInvalid) onDebugExport();
            }}>{rendering ? "Rendering…" : "Create Practice Tracks"}</Button>
        </div>
      </footer>
    </div>
    {compact && <Dialog open={mixOpen} onOpenChange={setMixOpen}><DialogContent className="practice-mix-sheet">
      <DialogTitle>Mix &amp; renderer</DialogTitle><DialogDescription>Practice track levels and MuseScore setup.</DialogDescription>
      {mix}<div className="dialog-footer"><DialogClose render={<Button variant="outline" />}>Done</DialogClose></div>
    </DialogContent></Dialog>}
    <DialogContent className="renderer-settings" finalFocus={compact ? mixButton : rendererButton}>
      <div className="dialog-header"><DialogTitle>MuseScore settings</DialogTitle>
        <DialogClose render={<Button variant="ghost" size="icon" />} aria-label="Close MuseScore settings">×</DialogClose></div>
      <DialogDescription>MuseScore 4.7.x and its matching MS Basic SoundFont are required for MP3 export.</DialogDescription>
      <FieldGroup>
        {(["executable", "soundfont"] as const).map((kind) => <RendererPath key={kind} kind={kind} value={config[kind]}
          placeholder={environment?.[kind] ?? "Detect automatically"} disabled={disabled} onChange={onConfigChange} onBrowse={onBrowse} />)}
        <Button className="self-start" variant="outline" disabled={disabled} data-action="practice-detect" onClick={onDetect}>{checking ? "Checking renderer…" : "Check renderer and sounds"}</Button>
        <p className="muted">Check renderer and sounds after changing a path.</p>
        {environment?.version && <p className="text-success">Detected MuseScore {environment.version}</p>}
        {environment?.error && <p className="text-danger" role="alert">{environment.error}</p>}
        <p className="muted">Keep MuseScore closed during rendering. Scorewing temporarily controls the built-in metronome preference and restores it when rendering ends.</p>
      </FieldGroup>
      <div className="dialog-footer"><DialogClose render={<Button />}>Done</DialogClose></div>
    </DialogContent>
  </Dialog>;
}
