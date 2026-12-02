import { CheckIcon, GripVerticalIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "./components/ui/button.tsx";
import type { DiffStaffSelection, Inspection } from "./model.ts";

export interface Staff extends DiffStaffSelection {
  label: string;
  display: string;
}
export interface StaffPair { older?: Staff; newer?: Staff }
type Side = "older" | "newer";

function uniqueStaves(staves: Staff[]) {
  const unique = new Map<string, Staff | null>();
  for (const staff of staves) unique.set(staff.label, unique.has(staff.label) ? null : staff);
  return unique;
}

export function scoreStaves(score: Inspection): Staff[] {
  const staves = score.parts.flatMap((part) => Array.from({ length: part.staff_count ?? 1 }, (_, index) => {
    const title = part.name.trim();
    const label = (part.staff_count ?? 1) > 1 ? `${title} · Staff ${index + 1}` : title;
    return { part_id: part.id, staff: index + 1, label, display: label };
  }));
  const unique = uniqueStaves(staves);
  return staves.map((staff, index) => ({
    ...staff,
    display: unique.get(staff.label) ? staff.label : `${staff.label} · ${index + 1}`,
  }));
}

export function defaultStaffPairs(older: Staff[], newer: Staff[]): StaffPair[] {
  const newerByName = uniqueStaves(newer);
  return [...uniqueStaves(older)].flatMap(([label, oldStaff]) => {
    const newStaff = newerByName.get(label);
    return oldStaff && newStaff ? [{ older: oldStaff, newer: newStaff }] : [];
  });
}

function sameStaff(a?: Staff, b?: Staff) {
  return !!a && !!b && a.part_id === b.part_id && a.staff === b.staff;
}

export function DiffMatcher({ older, newer, pairs, busy, closing, onChange, onBack, onExport }: {
  older: Inspection; newer: Inspection; pairs: StaffPair[]; busy: boolean; closing: boolean;
  onChange: (pairs: StaffPair[]) => void; onBack: () => void; onExport: () => void;
}) {
  const [selected, setSelected] = useState<{ side: Side; staff: Staff } | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [dragging, setDragging] = useState<{ side: Side; staff: Staff } | null>(null);
  const gesture = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const lists = { older: scoreStaves(older), newer: scoreStaves(newer) };
  const complete = pairs.filter((pair) => pair.older && pair.newer).length;
  const completeLabel = `${complete} complete ${complete === 1 ? "pair" : "pairs"}`;

  function clearGesture(pointerId: number) {
    if (gesture.current?.id !== pointerId) return;
    gesture.current = null;
    setDragging(null);
    setDropTarget(null);
  }

  function slotAt(x: number, y: number, side: Side) {
    const target = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-staff-side]");
    return target?.dataset.staffSide === side && target.dataset.staffIndex !== undefined
      ? Number(target.dataset.staffIndex) : null;
  }

  function assign(side: Side, staff: Staff, index: number) {
    const next = pairs.map((pair) => sameStaff(pair[side], staff) ? { ...pair, [side]: undefined } : { ...pair });
    if (index === next.length) next.push({});
    next[index][side] = staff;
    onChange(next.filter((pair) => pair.older || pair.newer));
    setSelected(null);
  }
  function slot(side: Side, index: number, staff?: Staff) {
    const name = side === "older" ? "Older" : "Newer";
    return <Button variant="outline" className="matcher-slot"
      data-staff-side={side} data-staff-index={index} data-empty={!staff} data-drop-target={dropTarget === `${side}:${index}`}
      aria-label={`${name} slot ${index + 1}${staff ? `: ${staff.display}` : ", empty"}`}
      title={staff?.display}
      disabled={busy || closing} onClick={() => { if (selected?.side === side) assign(side, selected.staff, index); }}>
      <span className="truncate">{staff?.display ?? `+  ${name} staff`}</span>
    </Button>;
  }
  function panel(side: Side) {
    const score = side === "older" ? older : newer;
    return <section className="matcher-panel" aria-label={`${side} staves`}>
      <header><strong>{side === "older" ? "Older" : "Newer"} staves</strong><small>{score.name}</small></header>
      <div className="matcher-list">{lists[side].map((staff) => {
        const paired = pairs.some((pair) => pair.older && pair.newer && sameStaff(pair[side], staff));
        const active = selected?.side === side && sameStaff(selected.staff, staff);
        return <Button variant="outline" className="matcher-staff" key={`${staff.part_id}:${staff.staff}`}
          aria-pressed={active} data-dragging={dragging?.side === side && sameStaff(dragging.staff, staff)}
          aria-label={paired ? `${staff.display}, already in a pair` : staff.display} title={staff.display}
          disabled={busy || closing}
          onClick={(event) => {
            if (suppressClick.current && event.detail !== 0) { suppressClick.current = false; return; }
            setSelected(active ? null : { side, staff });
          }}
          onPointerDown={(event) => {
            if (event.button !== 0 || gesture.current) return;
            suppressClick.current = false;
            gesture.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const drag = gesture.current;
            if (drag?.id !== event.pointerId) return;
            if (!drag.moved) {
              if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return;
              drag.moved = true;
              setSelected(null);
              setDragging({ side, staff });
            }
            const index = slotAt(event.clientX, event.clientY, side);
            setDropTarget(index === null ? null : `${side}:${index}`);
          }}
          onPointerUp={(event) => {
            const drag = gesture.current;
            if (drag?.id !== event.pointerId) return;
            clearGesture(event.pointerId);
            if (!drag.moved) return;
            suppressClick.current = true;
            const index = slotAt(event.clientX, event.clientY, side);
            if (index !== null) assign(side, staff, index);
          }}
          onPointerCancel={(event) => clearGesture(event.pointerId)}
          onLostPointerCapture={(event) => clearGesture(event.pointerId)}>
          <GripVerticalIcon data-icon="inline-start" aria-hidden="true" />
          <span className="truncate">{staff.display}</span>
          {paired && <CheckIcon data-icon="inline-end" aria-hidden="true" />}
        </Button>;
      })}</div>
      <small>✓ &nbsp;Already in a pair</small>
    </section>;
  }
  return <section className="matcher" aria-labelledby="matcher-heading"
    onKeyDown={(event) => { if (event.key === "Escape" && selected) { event.stopPropagation(); setSelected(null); } }}>
    <header><h2 id="matcher-heading" ref={heading} tabIndex={-1}>Match staves</h2><p className="muted">Step 2 of 2 · Drag a staff into a pair, or select a staff and then choose a slot.</p></header>
    <div className="matcher-grid">
      {panel("older")}
      <section className="matcher-pairs" aria-label="Staff pairs">
        <header><strong>Staff pairs</strong><small>{complete ? completeLabel : "No complete pairs"}</small></header>
        <div className="matcher-rows">
          <div className="matcher-columns"><small>OLDER</small><small>NEWER</small></div>
          {pairs.map((pair, index) => <div className="matcher-row" key={index}>
            {slot("older", index, pair.older)}<span aria-hidden="true">↔</span>{slot("newer", index, pair.newer)}
            <Button size="icon" variant="outline" aria-label={`Remove pair ${index + 1}`} disabled={busy || closing} onClick={() => onChange(pairs.filter((_, i) => i !== index))}>×</Button>
          </div>)}
          <div className="matcher-row">{slot("older", pairs.length)}<span />{slot("newer", pairs.length)}<span /></div>
          {!pairs.length && <small>Add an older and a newer staff to compare.</small>}
        </div>
        {pairs.length > 0 && <small className="matcher-pair-hint">{dropTarget
          ? `Drop the ${dropTarget.startsWith("older:") ? "older" : "newer"} staff into this slot.`
          : "Only completed pairs will be compared."}</small>}
      </section>
      {panel("newer")}
    </div>
    <div className="matcher-legend"><span>Pitch, lyrics, dynamics, and other changes</span><span>Same pitch, different voice</span></div>
    <p className="muted">Unpaired staves stay unmarked in the exported newer score.</p>
    <footer className="workspace-command-bar">
      <Button variant="outline" disabled={busy} onClick={onBack}>‹ Back to versions</Button>
      <span className="muted" role="status">{complete ? `${completeLabel} · ${lists.older.length - complete} older and ${lists.newer.length - complete} newer unpaired` : "Add a complete pair to export"}</span>
      <Button data-action="export" disabled={busy || closing || complete === 0} onClick={onExport}>Export marked newer version</Button>
    </footer>
  </section>;
}
