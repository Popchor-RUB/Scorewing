import { Fragment, useEffect, useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowDown, ArrowUp, GripVertical, ListFilter, Plus, Trash2, TriangleAlert } from "lucide-react";
import { Button } from "./components/ui/button";
import { Combobox, ComboboxCollection, ComboboxContent, ComboboxGroup, ComboboxInput, ComboboxItem, ComboboxLabel, ComboboxList, ComboboxSeparator } from "./components/ui/combobox";
import { Field, FieldError, FieldGroup, FieldLabel } from "./components/ui/field";
import { Input } from "./components/ui/input";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "./components/ui/select";
import { instrumentName, isVisibilityMatch, matchesInstrumentRule, validateInstrumentRule, type InstrumentRule } from "./instrument-rules";
import type { PracticePart, PresetId, SoundPreset } from "./model";
import "./instrument-rules-window.css";

export type InstrumentRulesWindowState = {
  rules: InstrumentRule[];
  parts?: PracticePart[];
  catalog?: SoundPreset[];
  saveError?: string;
};

declare global {
  interface Window { __SCOREWING_INSTRUMENT_RULES_STATE__?: InstrumentRulesWindowState }
}

type Sound = PresetId | "musescore" | undefined;
type Draft = { id: number; rule: InstrumentRule };

function soundKey(sound: Sound): string {
  if (!sound) return "none";
  if (sound === "musescore") return sound;
  return `${sound.bank}:${sound.program}`;
}

function RuleSound({ label, value, presets, onChange }: {
  label: string; value: Sound; presets: readonly SoundPreset[] | undefined; onChange: (value: Sound) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const key = soundKey(value);
  const selected = presets?.find((preset) => soundKey(preset) === key);
  const unavailable = typeof value === "object" && presets !== undefined && !selected;
  const labelForKey = (item: string) => {
    if (item === "none") return "No change";
    if (item === "musescore") return "Use MuseScore Sound";
    return presets?.find((preset) => soundKey(preset) === item)?.name ?? `Unavailable sound (${item})`;
  };
  const permanent = ["none", "musescore"];
  const catalog = (presets ?? []).filter((preset) => !query || preset.name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(soundKey);
  const groups = [{ label: "Defaults", items: permanent }, ...(catalog.length ? [{ label: "MS Basic", items: catalog }] : [])];
  return <Field className="min-w-0">
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Combobox items={groups} value={key} filter={null} inputValue={query ?? labelForKey(key)} open={open}
      itemToStringLabel={labelForKey}
      onOpenChange={(next) => { setOpen(next); if (!next) setQuery(null); }}
      onInputValueChange={(next, details) => { if (details.reason === "input-change") { setQuery(next); setOpen(true); } }}
      onValueChange={(next, details) => {
        if (next === null) { details.cancel(); return; }
        if (next === "none") onChange(undefined);
        else if (next === "musescore") onChange("musescore");
        else {
          const preset = presets?.find((entry) => soundKey(entry) === next);
          if (preset) onChange({ bank: preset.bank, program: preset.program });
        }
        setQuery(null); setOpen(false);
      }}>
      <ComboboxInput id={id} aria-describedby={unavailable ? `${id}-warning` : undefined}
        onFocus={(event) => { setOpen(true); event.target.select(); }} />
      <ComboboxContent><ComboboxList>{(group: typeof groups[number], index: number) => <Fragment key={group.label}>
        {index > 0 && <ComboboxSeparator />}
        <ComboboxGroup items={group.items}><ComboboxLabel>{group.label}</ComboboxLabel>
          <ComboboxCollection>{(item: string) => <ComboboxItem key={item} value={item}>{labelForKey(item)}</ComboboxItem>}</ComboboxCollection>
        </ComboboxGroup>
      </Fragment>}</ComboboxList></ComboboxContent>
    </Combobox>
    {unavailable && <p id={`${id}-warning`} className="instrument-rule-warning">
      <TriangleAlert size={13} aria-hidden="true" /> Preset unavailable. This action uses the MuseScore sound if compatible.
    </p>}
  </Field>;
}

function RuleSelect({ label, value, options, onChange }: {
  label: string; value: string; options: readonly { value: string; label: string; description?: string }[]; onChange: (value: string) => void;
}) {
  const id = useId();
  return <Field className="min-w-0">
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Select value={value} onValueChange={(next) => { if (next !== null) onChange(next); }}>
      <SelectTrigger id={id} className="w-full min-w-0"><SelectValue>{options.find((option) => option.value === value)?.label}</SelectValue></SelectTrigger>
      <SelectContent><SelectGroup>{options.map((option) => <SelectItem key={option.value} value={option.value} label={option.label}>
        <span>{option.label}{option.description && <small className="instrument-rule-option-description">{option.description}</small>}</span>
      </SelectItem>)}</SelectGroup></SelectContent>
    </Select>
  </Field>;
}

const operators = [
  { value: "contains", label: "Contains", description: "Find text anywhere in the name." },
  { value: "matches", label: "Matches", description: "Compare the entire name." },
  { value: "regex", label: "Regex matches", description: "Find a regular-expression match." },
  { value: "visible", label: "Is visible", description: "Match instruments shown in the score." },
  { value: "hidden", label: "Is hidden", description: "Match instruments hidden in the score." },
] as const;
const actions = [{ value: "none", label: "No change" }, { value: "on", label: "On" }, { value: "off", label: "Off" }] as const;

function InstrumentRulesEditor({ rules, parts, presets, onSave, onClose, saveError, saving, onEdit }: {
  rules: readonly InstrumentRule[]; parts: readonly PracticePart[] | null; presets: readonly SoundPreset[] | undefined;
  onSave: (rules: InstrumentRule[]) => void; onClose: () => void;
  saveError: string; saving: boolean; onEdit: () => void;
}) {
  const [draft, setDraft] = useState<Draft[]>(() => rules.map((rule, id) => ({ id, rule: { ...rule } })));
  const nextId = useRef(rules.length);
  const focusRule = useRef<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const pointer = useRef<{ id: number; x: number; y: number } | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [dropTarget, setDropTarget] = useState<number | null>(null);
  const errors = draft.map(({ rule }) => validateInstrumentRule(rule));
  const invalid = errors.some((error) => error.pattern || error.actions);
  const addRuleButton = <Button variant="outline" onClick={() => {
    onEdit();
    const id = nextId.current++;
    focusRule.current = id;
    setDraft((current) => [...current, { id, rule: { operator: "contains", pattern: "" } }]);
  }}><Plus data-icon="inline-start" /> Add rule</Button>;
  function update(id: number, patch: Partial<InstrumentRule>) {
    onEdit();
    setDraft((current) => current.map((entry) => entry.id === id ? { ...entry, rule: { ...entry.rule, ...patch } } : entry));
  }
  function move(from: number, to: number) {
    if (from !== to) onEdit();
    setDraft((current) => {
      if (from < 0 || to < 0 || from >= current.length || to >= current.length || from === to) return current;
      const next = [...current];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }
  function targetAt(x: number, y: number) {
    const target = list.current?.ownerDocument.elementFromPoint(x, y)?.closest<HTMLElement>("[data-rule-index]");
    return target && list.current?.contains(target) ? Number(target.dataset.ruleIndex) : null;
  }
  function endDrag(pointerId: number) {
    if (pointer.current?.id !== pointerId) return;
    pointer.current = null;
    setDragging(null);
    setDropTarget(null);
  }
  useEffect(() => {
    const scrollArea = list.current;
    if (dragging === null || !scrollArea) return;
    let frame = requestAnimationFrame(scroll);
    function scroll() {
      const position = pointer.current;
      if (!position || !scrollArea) return;
      const { left, right, top, bottom } = scrollArea.getBoundingClientRect();
      if (position.x >= left && position.x <= right && position.y >= top && position.y <= bottom) {
        const edge = 30;
        const delta = position.y < top + edge ? -8 : position.y > bottom - edge ? 8 : 0;
        if (delta) {
          scrollArea.scrollTop += delta;
          setDropTarget(targetAt(position.x, position.y));
        }
      }
      frame = requestAnimationFrame(scroll);
    }
    return () => cancelAnimationFrame(frame);
  }, [dragging]);
  return <main className="instrument-rules-window">
      <header className="instrument-rules-header">
        <h1>Instrument Rules</h1>
        <p>Set defaults for all scores by instrument name or visibility.</p>
      </header>
      {draft.length > 0 && <div className="instrument-rules-toolbar">
        <div><strong>Rule order</strong><p>Rules run top to bottom. For each setting, the last matching rule wins.</p></div>
        {addRuleButton}
      </div>}
      <div className="instrument-rules-list" ref={list}>
        {!draft.length && <div className="instrument-rules-empty">
          <span className="instrument-rules-empty-icon" aria-hidden="true"><ListFilter size={18} /></span>
          <h2>No instrument rules yet</h2>
          <p>With no rules, sounds and checkbox defaults come from the MuseScore score.</p>
          {parts === null && <p>Open a score to preview matching instruments.</p>}
          {addRuleButton}
        </div>}
        {draft.map(({ id, rule }, index) => {
          const error = errors[index];
          const matched = parts?.filter((part) => matchesInstrumentRule(rule, part)).map(instrumentName) ?? [];
          const dropPosition = dropTarget === index && dragging !== null && dragging !== index ? dragging < index ? "after" : "before" : undefined;
          return <section key={id} className="instrument-rule" data-rule-index={index}
            data-dragging={dragging === index || undefined} data-drop-position={dropPosition} aria-label={`Rule ${index + 1}`}>
             <div className="instrument-rule-heading">
               {/* Pointer capture keeps this drag separate from Tauri's native file-drop handling. */}
               <span className="instrument-rule-grip" aria-hidden="true"
                 onPointerDown={(event) => {
                   if (event.button !== 0 || pointer.current) return;
                   event.preventDefault();
                   pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
                   event.currentTarget.setPointerCapture(event.pointerId);
                   setDragging(index);
                 }}
                 onPointerMove={(event) => {
                   if (pointer.current?.id !== event.pointerId) return;
                   pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
                   setDropTarget(targetAt(event.clientX, event.clientY));
                 }}
                 onPointerUp={(event) => {
                   if (pointer.current?.id !== event.pointerId) return;
                   const target = targetAt(event.clientX, event.clientY);
                   if (target !== null) move(index, target);
                   endDrag(event.pointerId);
                 }}
                 onPointerCancel={(event) => endDrag(event.pointerId)}
                 onLostPointerCapture={(event) => endDrag(event.pointerId)}><GripVertical /></span>
              <strong>Rule {index + 1}</strong>
              <div className="instrument-rule-controls">
                 <Button variant="outline" size="icon" aria-label={`Move rule ${index + 1} up`} disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp data-icon="inline-start" /></Button>
                 <Button variant="outline" size="icon" aria-label={`Move rule ${index + 1} down`} disabled={index === draft.length - 1} onClick={() => move(index, index + 1)}><ArrowDown data-icon="inline-start" /></Button>
                  <Button variant="outline" size="icon" aria-label={`Remove rule ${index + 1}`} onClick={() => { onEdit(); setDraft((current) => current.filter((entry) => entry.id !== id)); }}><Trash2 data-icon="inline-start" /></Button>
              </div>
            </div>
            <FieldGroup className="instrument-rule-fields">
              <div className="instrument-rule-match">
                <RuleSelect label="Match type" value={rule.operator} options={operators} onChange={(value) => update(id, { operator: value as InstrumentRule["operator"] })} />
                {!isVisibilityMatch(rule.operator) && <Field data-invalid={!!error.pattern}>
                   <div className="instrument-rule-pattern-label">
                     <FieldLabel htmlFor={`instrument-rule-pattern-${id}`}>Instrument name</FieldLabel>
                     <span className="instrument-rule-case" id={`instrument-rule-case-${id}`}>Case-insensitive</span>
                   </div>
                   <Input id={`instrument-rule-pattern-${id}`} value={rule.pattern ?? ""} aria-invalid={!!error.pattern}
                     aria-describedby={`instrument-rule-case-${id}${error.pattern ? ` instrument-rule-error-${id}` : ""}`}
                     ref={(input) => { if (input && focusRule.current === id) { focusRule.current = null; input.focus(); } }}
                     onChange={(event) => update(id, { pattern: event.target.value })} />
                   {error.pattern && <FieldError id={`instrument-rule-error-${id}`}>{error.pattern}</FieldError>}
                </Field>}
              </div>
              <div className="instrument-rule-actions">
                <RuleSound label="Practice sound" value={rule.foreground_sound} presets={presets} onChange={(value) => update(id, { foreground_sound: value })} />
                <RuleSound label="Background sound" value={rule.background_sound} presets={presets} onChange={(value) => update(id, { background_sound: value })} />
                {(["create_track", "include_in_background"] as const).map((field) => <RuleSelect key={field}
                  label={field === "create_track" ? "Create practice track" : "Include in background"}
                  value={rule[field] === undefined ? "none" : rule[field] ? "on" : "off"} options={actions}
                  onChange={(value) => update(id, { [field]: value === "none" ? undefined : value === "on" })} />)}
              </div>
              {error.actions && <FieldError>{error.actions}</FieldError>}
            </FieldGroup>
            <div className="instrument-rule-preview">{parts === null ? "Open a score to preview matching instruments." : matched.length ? <>Matches in this score: <strong>{matched.join(", ")}</strong></> : "No instruments match in this score."}</div>
          </section>;
        })}
      </div>
      <footer className="instrument-rules-footer"><span role={saveError ? "alert" : undefined} className={invalid || saveError ? "text-danger" : "muted"}>
        {saveError || (invalid ? "Fix the highlighted fields to save." : parts === null ? "Rules apply to every score you open." : "Manual choices in this score are kept when you save.")}
      </span><div>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={saving || invalid || (!draft.length && !rules.length)} onClick={() => onSave(draft.map(({ rule }) => rule))}>Save rules</Button>
      </div></footer>
  </main>;
}

function InstrumentRulesWindow() {
  const [state, setState] = useState<InstrumentRulesWindowState>(() => window.__SCOREWING_INSTRUMENT_RULES_STATE__ ?? { rules: [] });
  const [saveError, setSaveError] = useState(state.saveError ?? "");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  useEffect(() => {
    let disposed = false;
    const subscription = listen<InstrumentRulesWindowState>("instrument-rules-state", ({ payload }) => {
      if (disposed) return;
      setState(payload);
      if (payload.saveError) {
        setSaveError(payload.saveError);
        savingRef.current = false;
        setSaving(false);
      }
    }, { target: "instrument-rules" });
    // The score or catalog may have changed before this webview registered its listener.
    void subscription.then(() => {
      if (!disposed) return invoke("instrument_rules_ready");
    }).catch((error) => {
      if (!disposed) setSaveError(`Could not receive instrument rules updates: ${String(error)}`);
    });
    return () => { disposed = true; void subscription.then((unlisten) => unlisten()).catch(console.error); };
  }, []);

  function close() {
    void invoke("close_instrument_rules").catch((error) => setSaveError(`Could not close the instrument rules window: ${String(error)}`));
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !event.defaultPrevented && !event.isComposing && !event.repeat) close();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return <InstrumentRulesEditor rules={state.rules} parts={state.parts ?? null} presets={state.catalog}
    saveError={saveError} saving={saving} onEdit={() => setSaveError("")} onClose={close}
    onSave={(rules) => {
      if (savingRef.current) return;
      savingRef.current = true;
      setSaving(true);
      setSaveError("");
      void invoke("save_instrument_rules", { rules }).catch((error) => {
        savingRef.current = false;
        setSaving(false);
        setSaveError(`Could not save instrument rules: ${String(error)}`);
      });
    }} />;
}

export function mountApp(container: HTMLElement): () => void {
  const root = createRoot(container);
  root.render(<InstrumentRulesWindow />);
  return () => root.unmount();
}
