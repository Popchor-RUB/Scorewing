import { Button } from "./components/ui/button.tsx";
import { DiffFileSelectors } from "./diff-pair-modal.tsx";
import type { Inspection } from "./model.ts";

export function DiffWorkspace({ older, newer, busy, onChoose, onSwap, onContinue }: {
  older?: Inspection; newer: Inspection; busy: boolean;
  onChoose: (version: "old" | "new") => void; onSwap: () => void; onContinue: () => void;
}) {
  return <section className="diff-card diff-workspace" aria-labelledby="diff-heading">
    <div className="diff-content">
      <header><h2 id="diff-heading">Compare score versions</h2><p className="muted">Step 1 of 2 · Choose the older and newer score.</p></header>
      <DiffFileSelectors older={older} newer={newer} disabled={busy} onChoose={onChoose} onSwap={onSwap} />
      <div className="diff-note"><p>Next, review which staves to compare. Both source files remain intact.</p><p>The comparison is exported as a marked copy of the newer score.</p></div>
    </div>
    <footer className="workspace-command-bar"><span className="muted">{older ? "Both versions selected" : "Choose an older version to continue"}</span>
      <Button data-action="export" disabled={busy || !older} onClick={onContinue}>Continue to matching</Button>
    </footer>
  </section>;
}
