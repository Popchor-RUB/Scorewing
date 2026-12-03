import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "./components/ui/button.tsx";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "./components/ui/dialog.tsx";
import { Progress } from "./components/ui/progress.tsx";
import type { PracticeProgress, PracticeResult } from "./model.ts";
import { advancePracticeProgress } from "./practice-progress.ts";

function RenderingProgress({ completed, running, total, cancelling }: {
  completed: number;
  running: number;
  total: number;
  cancelling: boolean;
}) {
  const [percentage, setPercentage] = useState(0);
  const value = advancePracticeProgress(percentage, completed, running, total, 0);

  useEffect(() => {
    setPercentage((value) => advancePracticeProgress(value, completed, running, total, 0));
    if (!running || cancelling) return;
    let previous = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const elapsed = now - previous;
      previous = now;
      setPercentage((value) => advancePracticeProgress(value, completed, running, total, elapsed));
    }, 100);
    return () => window.clearInterval(timer);
  }, [completed, running, total, cancelling]);

  return <Progress className="w-full" aria-label="Practice track rendering" value={value} />;
}

function PracticeProgressContent({ progress, total: selectedTotal, cancelling, onCancel }: {
  progress?: PracticeProgress;
  total: number;
  cancelling: boolean;
  onCancel: () => void;
}) {
  const { completed = 0, running = 0, total = selectedTotal } = progress ?? {};
  const preparing = progress?.phase === "preparation";
  const runningLabel = preparing
    ? (running === 1 ? "preparation job" : "preparation jobs")
    : (running === 1 ? "export" : "exports");
  return <>
    <DialogTitle>Exporting practice tracks</DialogTitle>
    <DialogDescription>Completed files are kept if rendering is cancelled.</DialogDescription>
    <div className="practice-progress dialog-body flex flex-col gap-4">
      <p role="status">{cancelling ? "Cancelling…" : progress?.stage ?? "Choose a folder for your practice tracks."} · {completed} / {total} {preparing ? "preparation steps" : "tracks"} completed</p>
      <p className="muted">{running} {runningLabel} currently running</p>
      {progress?.phase === "rendering"
        ? <RenderingProgress completed={completed} running={running} total={total} cancelling={cancelling} />
        : <Progress className="w-full" aria-label="Practice file preparation" value={total > 0 ? 100 * completed / total : 0} />}
    </div>
    <div className="dialog-footer">
      <Button variant="outline" disabled={cancelling} data-action="practice-cancel" onClick={onCancel}>{cancelling ? "Cancelling…" : "Cancel export"}</Button>
    </div>
  </>;
}

export function PracticeExportModal({ result, progress, total, cancelling, onCancel, onClose }: {
  result: PracticeResult | null;
  progress?: PracticeProgress;
  total: number;
  cancelling: boolean;
  onCancel: () => void;
  onClose: () => void;
}) {
  const [opening, setOpening] = useState<string | null>(null);
  const [error, setError] = useState("");
  const doneButton = useRef<HTMLButtonElement>(null);
  const temporaryDirectory = result?.temporary_directory;
  const folders = [...new Set((result?.completed ?? [])
    .map((track) => track.path.replaceAll("\\", "/").split("/").at(-2))
    .filter((folder): folder is string => !!folder))]
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  useEffect(() => { if (result) doneButton.current?.focus(); }, [result]);

  async function openFolder(directory: string) {
    if (opening) return;
    setOpening(directory); setError("");
    try { await invoke("open_practice_export_folder", { directory }); }
    catch (error) { setError(`Could not open the folder: ${String(error)}`); }
    finally { setOpening(null); }
  }

  return <Dialog open disablePointerDismissal={!result} onOpenChange={(open, details) => {
    if (!open && !result) { details.cancel(); return; }
    if (!open) onClose();
  }}>
    <DialogContent className="practice-export-dialog" finalFocus={() => document.querySelector<HTMLButtonElement>('[data-action="practice-export"]')}>
      {result ? <>
        <div className="dialog-header"><DialogTitle>{result.cancelled ? "Rendering cancelled" : result.error ? "Rendering stopped" : "Practice tracks created"}</DialogTitle>
          <DialogClose render={<Button variant="ghost" size="icon" />} aria-label="Close practice track completion">×</DialogClose></div>
        <DialogDescription>{result.completed.length} completed {result.completed.length === 1 ? "track" : "tracks"} saved in:</DialogDescription>
        <div className="dialog-body">
          <p className="practice-export-path select-text wrap-anywhere">{result.directory}</p>
          {!result.cancelled && !result.error && <>
            <ul className="practice-result-folders" aria-label="Exported section folders">{folders.map((folder) => <li key={folder}>{folder}/</li>)}</ul>
            <p className="muted">Section folders are saved directly here. Each contains its MP3 tracks.</p>
            <p className="muted">192 kbps MP3</p>
          </>}
          {result.error && <p role="alert" className="text-danger">{result.error}</p>}
          {(result.cancelled || result.error) && <ul className="practice-result-files">{result.completed.map((track) => <li key={track.key}>{track.name}<p className="muted wrap-anywhere">{track.path}</p></li>)}</ul>}
          {temporaryDirectory && <div className="grid gap-1">
            <p className="font-semibold">Temporary files retained</p>
            <p className="muted select-text wrap-anywhere">{temporaryDirectory}</p>
          </div>}
          {error && <p className="text-danger" role="alert">{error}</p>}
        </div>
        <div className="dialog-footer">
          {temporaryDirectory && <Button variant="outline" className="mr-auto" data-action="practice-open-temporary-folder" disabled={opening !== null}
            onClick={() => void openFolder(temporaryDirectory)}>{opening === temporaryDirectory ? "Opening…" : "Open temporary folder"}</Button>}
          <Button ref={doneButton} variant="outline" data-action="practice-export-done" onClick={onClose}>Done</Button>
          <Button data-action="practice-open-folder" disabled={opening !== null} onClick={() => void openFolder(result.directory)}>{opening === result.directory ? "Opening…" : "Open folder"}</Button>
        </div>
      </> : <PracticeProgressContent progress={progress} total={total} cancelling={cancelling} onCancel={onCancel} />}
    </DialogContent>
  </Dialog>;
}
