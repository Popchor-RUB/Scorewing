# ScoreWing design

[scorewing.figcraft](scorewing.figcraft) is the single editable source of truth for the desktop UI. It contains all 73 screen/state frames on seven pages, including foundations, dark and compact variants, MuseScore import, export destinations, the update window, and the Instrument Rules window. The update-window layers and embedded application icon were merged into the main document using the Figcraft MCP.

Open [the gallery](index.html) to browse every frame, or select an individual PNG below. `screens/` contains exports from the consolidated document: desktop frames at 1× and update-window frames at 2×. Frame numbers are unique across the document and prefix export filenames.

## Updating the design

1. Open `docs/design/scorewing.figcraft` with the Figcraft MCP and edit the relevant frames for every user-requested design change. Add new screens, states, and variants to this document.
2. Save the document, inspect the affected layers, and visually check the rendered result. Export every affected frame to its matching PNG in `docs/design/screens/`; add new exports and remove obsolete ones. Preserve the export scales listed below unless deliberately changing them.
3. Update this inventory, `index.html`, and relevant behavioral notes in the same change. Each screen/state frame must have exactly one current PNG and gallery entry. Derive exports from Figcraft; do not edit PNGs or maintain another design source.
4. Show the updated design and obtain user approval before frontend implementation, as required by [AGENTS.md](../../AGENTS.md). Keep source, exports, gallery, and notes synchronized through later design revisions.

The November 5 instrument selection revision groups Split, Merge, and Practice instruments into expanded Visible instruments and Hidden instruments sections. Frames 03–05, 07, 09–15, 17–19, and 21–23 include the revised lists, defaults, and underlying dialog workspaces. Merge uses single-line instrument entries with smaller Grouped status immediately beside the name, and keeps its selected count and Create merge group button outside the scrolling list. Practice now uses separate instrument headings and two explicit checkbox/sound rows, editable shadcn combobox inputs, and visible disabled sound/default controls when unchecked. The revised design was approved for implementation on November 6, 2026.

The November 6 [default shadcn fields](notes/shadcn-fields.md) updates frames 03–05, 07, 09–19, and 21–23 to shared 32 px fields with 8 px corners, including the dark/compact variants and design foundations. It replaces custom field anatomy with the default `base-nova` Input, Select, Combobox, and Field composition. The design was approved on November 6, 2026, and the frontend now uses the default registry controls. See the field notes for implementation details and verification.

This consolidation preserves the existing screen layouts and behavioral requirements. Frames 17–19 describe the later MuseScore defaults and export warnings; frames 20–23 describe the later export naming and destination behavior. Use those feature notes for those behaviors when reading the original desktop handoff. Illustrated score names, paths, counts, and version numbers are sample data.

The Split preview revision in frames 03, 09, 17, and 19 is **approved and implemented**. Each generated staff shows one “First needed: Measure … · Beat …” line below its name and retains its source voice or chord-tone label. Use the first qualifying event in score order for that row: the first event in the source voice for Explicit voices and Chord tone 1, or the first chord wide enough for a higher chord tone. Rests and grace notes count when the split rules count them. Show the source measure label (or its position if unlabeled) and a 1-based beat in the written beat unit, with exact fractions for off-beat onsets. Use quarter-note units if the meter is missing or mixes beat units. Pickups start at Beat 1.

The Split staff naming revision in frames 03, 09, 17, 19, and 58 is **approved and implemented**. Each generated staff has an inline export-name field with the automatic name as its placeholder. Clear the field to restore that name. Custom names are trimmed, may repeat, and are remembered separately for each split mode while the score is open, including after deselection. The export uses the custom name as the full MusicXML label and replaces the abbreviation where one exists. Original staff names are unaffected.

The November 7 updater revision is **approved and implemented**. Frames 24–27 add a shadcn split button; frames 34–35 use default shadcn Progress (4 px muted track and primary indicator). Progress frames 34–35 and 48–49 place the release-notes link above “Downloading” and omit the percentage text. These four download frames also show a red destructive Cancel (stop and discard the partial update) and an outline Hide (continue in background) button. New light/dark frames 46–51 show the arrow menu, a manually reopened background download, and the saved update waiting for next start. Selecting **Install on next start** closes the window immediately and downloads without interrupting current work. The package and its signature must be saved together and verified again immediately before startup installation. See [update-window notes](notes/update-window.md) for safety and failure behavior. The frontend and native updater now implement this revision.

### Practice Tracks — export tempo

The tempo design in frames 05, 07, 10–15, and 21–23 is **approved**.

- Show **Tempo**, a percentage input, and **Reset to 100%** immediately before **Create Practice Tracks**. Accept whole numbers from 10% through 300%. Show an inline error and disable export for empty or invalid input. Disable the reset at 100%.
- Start at 100% on first use and remember the last exported percentage across scores and app launches. Resetting changes the current selection; the next export remembers it.
- Use one percentage for all selected instruments and ranges in the export. Scale every playback tempo and the 120 BPM default when no opening tempo is written. Sections use the prevailing tempo at their start. Gradual changes and fermatas follow MuseScore’s relative playback timing; pauses set in seconds retain their duration. The original score stays intact. The section exporter does not yet preserve the complete tempo map when a cut splits or inherits a gradual change; use whole-song export for those passages.

### Practice Tracks — per-instrument background level

The background level design in frames 05, 07, 10–15, 21–23, and 59–63 is **approved and implemented**.

- Label the global control **Background level (dB)**. Place a numeric dB field immediately to the right of each background sound picker. By default it shows and follows the current global level. Its muted background indicates inheritance; the field is still editable.
- An override uses a white field in light mode and the standard editable field color in dark mode. It stays fixed even if the global value later matches it. Clear the field and leave it to restore the current global value.
- The dB field stays immediately beside the background sound picker. Editing a level alone does not create an instrument-rule override or reveal **Reset instrument defaults**.
- The global and per-instrument fields accept −60 to 0 dB. More negative values are quieter, and 0 dB means no reduction. For example, the former 6 dB reduction is shown as −6 dB at the same loudness. Use the override only when that instrument accompanies another track; the instrument’s foreground level is unchanged.
- Unchecking **Include in background** disables the field and retains its override. Overrides survive tool switches while the score is open and reset when it is reopened.

### Practice Tracks — Instrument Rules

The separate Instrument Rules window shown in frames 64–66 and 68–73 is **approved and implemented**.

- Open **Instrument Rules** from the top-right corner of the center **Instruments** section. At the minimum Practice Tracks window size, it sits directly below **Mix & renderer**, aligned to the same width. Before opening a score, use **Practice Tracks** on Start and find **Instrument Rules** at the top right of the centered empty-state card. The shared rule list starts empty and applies to all scores.
- Open the editor in a separate, resizable desktop window so Practice Tracks stays usable. Selecting **Instrument Rules** again brings the existing editor forward and keeps its draft. The header, **Add rule**, and footer stay visible as the rule list scrolls. The mockups show an 862 × 674 default and a 724 × 528 minimum, including illustrative native window chrome.
- In **Match type**, choose a name or visibility condition. **Contains** searches for literal text and **Matches** compares the whole name; both ignore case and trim surrounding whitespace. **Regex matches** searches anywhere, ignores case, and accepts anchors for whole-name matches. **Is visible** and **Is hidden** use the instrument's visibility in the score and have no name field. Show each rule's matching row names, or a no-match message, when a score is open. When a score is closed, explain that opening one enables the preview.
- In each card, **Practice sound**, **Background sound**, **Create practice track**, and **Include in background** are independent. The sound combobox offers **No change**, **Use MuseScore Sound**, and searchable MS Basic presets. The two checkbox selects offer **No change**, **On**, and **Off**. No change lets an earlier rule or the fallback supply the field. Keep the two permanent sound options available when the preset catalog cannot be loaded.
- Run rules top to bottom. For each field, use the last matching rule that sets it. Reorder with the drag handle or the keyboard-accessible **Move up** and **Move down** buttons. Disable moves past the list ends. **Remove rule** removes it from the draft. **Cancel** and the native close control discard draft changes; **Save rules** applies them together.
- Blank patterns for name conditions, invalid regexes, and cards with no actions have inline errors and prevent saving. An unavailable saved preset is a warning: keep the choice and fall back to the score's MuseScore sound. Unset rule sound fields also use the compatible MuseScore sound. When none exists, leave the field unset and require a sound before exporting an enabled role. With no checkbox action, both roles start checked for visible instruments and unchecked for hidden instruments. The previous sound **Set Default** control and legacy global role sounds are superseded.
- Saving refreshes fields that have not been edited manually in the open score. **Reset instrument defaults** appears in a manually edited row's heading and reapplies all four defaults without changing its level. Reopening the score applies the saved rules afresh.

### Practice Tracks — debug exports

Right-click **Create Practice Tracks** to run the same export with its working files retained in the operating system’s temporary directory. Left-click keeps the standard automatic cleanup. The debug result shows the exact temporary path and an **Open temporary folder** action, including when rendering stops or is cancelled after staging begins. **Open folder** still opens the MP3 destination. Frames 59–62 are approved.

### Practice Tracks — export progress

The export dialog uses the same progress bar for both phases. First it counts completed preparation steps, including shared score preparation and the selected rehearsal sections. Once preparation reaches 100%, the bar resets to 0% and counts rendered tracks. **Cancel export** is available in both phases. Frames 63 and 10 are approved and implemented.

### Compare score versions — staff matching

The staff-matching revision in frames 06 and 52–57 is approved and implemented.

- **Choose versions.** Both the Compare workspace and the two-file drop dialog continue to the same matching screen. Back preserves edits for the same selections; replacing either file or swapping versions rebuilds the default pairs.
- **Match staves.** All staves stay in their respective side panels in score order. Multi-staff instruments use labels such as “Piano · Staff 1.” Exact labels that occur once on each side match automatically, ignoring surrounding whitespace. Repeated labels stay unpaired and show their position in score order for disambiguation.
- **Edit pairs.** Drag a staff into an empty or occupied center slot on its own side, or select a staff and activate the target slot with the keyboard. Each staff can be assigned once; moving it frees the previous slot and leaves the other staff in place. The remove button clears the row. The three panes retain their order at the minimum window size and allow scrolling for longer lists.
- **Export.** Enable export when there is at least one complete pair. Keep the full newer score and leave unmatched staves unmarked. Use orange for pitch, lyrics, dynamics, and other musical changes; use purple on a note whose pitch stays the same and whose voice label changes, even when it also changes rhythm. Separately marked objects such as lyrics and dynamics stay orange. In multi-staff instruments, dynamics follow their explicit staff number or staff 1 by default. The core automatic comparison API retains its matching rules and shares the new colors. ScoreWing’s CLI has no comparison command.

## Behavioral notes and history

The implemented November 6 start-page revision keeps a compact dashed dropzone fixed above Last opened scores, with no score-list subtitle. The primary shadcn Open score button sits inside the 96 px dropzone, beside the centered prompt “Drop a score here, or”. Omit the shortcut label beside the button while retaining the keyboard command. The button opens the native file picker; dropping one score opens it and dropping two versions compares them. The comparison hint remains underneath. Keep the score section independently scrollable and retain the configured Lucide DownloadIcon and FolderClosedIcon. Frame 01 shows the **Practice Tracks** entry point below the dropzone.

- [Field audit and default shadcn controls — implemented](notes/shadcn-fields.md)
- [Desktop design brief and invariants, including visibility groups and selection defaults](notes/desktop.md)
- [MuseScore import and export warnings](notes/musescore-import.md)
- [Export names and practice destinations](notes/export-destinations.md)
- [Update window](notes/update-window.md)
- [Historical desktop implementation plan](notes/desktop-implementation-plan.md) — records the original migration handoff; implementation and verification status is recorded in the feature notes.

These notes preserve decisions and historical verification evidence; the editable visual design lives in `scorewing.figcraft`.

## Screen inventory

| Frame | Figcraft page | Layer ID | PNG | Scale | Current revision |
| --- | --- | --- | --- | --- | --- |
| 01 · Start | 01 · Desktop workspaces | `7` | [01-start.png](screens/01-start.png) | 1× | Practice Tracks entry below the score dropzone · implemented |
| 02 · Tool chooser | 01 · Desktop workspaces | `47` | [02-tool-chooser.png](screens/02-tool-chooser.png) | 1× | — |
| 03 · Split instruments | 01 · Desktop workspaces | `99` | [03-split.png](screens/03-split.png) | 1× | Editable export names with first-needed measure and beat · implemented |
| 04 · Merge instruments | 01 · Desktop workspaces | `184` | [04-merge.png](screens/04-merge.png) | 1× | Visibility groups; single-line entries; inline statuses; fixed merge footer; default shadcn fields · implemented |
| 05 · Practice Tracks | 01 · Desktop workspaces | `279` | [05-practice.png](screens/05-practice.png) | 1× | Instrument Rules at the top right of Instruments; reset in the edited Soprano row · implemented |
| 06 · Choose score versions | 01 · Desktop workspaces | `423` | [06-diff.png](screens/06-diff.png) | 1× | Step 1: choose versions and continue to matching · approved |
| 07 · Practice Tracks — Dark | 02 · Dark and compact | `485` | [07-practice-dark.png](screens/07-practice-dark.png) | 1× | Instrument Rules at the top right of Instruments in dark mode · implemented |
| 08 · Tool chooser — Dark | 02 · Dark and compact | `631` | [08-tool-chooser-dark.png](screens/08-tool-chooser-dark.png) | 1× | — |
| 09 · Minimum window | 02 · Dark and compact | `683` | [09-split-compact.png](screens/09-split-compact.png) | 1× | Compact staff name, first-needed measure and beat, and source · implemented |
| 10 · Export in progress — Rendering | 03 · Dialogs and feedback | `765` | [10-export-progress.png](screens/10-export-progress.png) | 1× | Background level fields behind the rendering dialog · approved |
| 11 · Export complete | 03 · Dialogs and feedback | `921` | [11-export-complete.png](screens/11-export-complete.png) | 1× | Background level fields behind the completion dialog · approved |
| 12 · Renderer settings | 03 · Dialogs and feedback | `1083` | [12-renderer-settings.png](screens/12-renderer-settings.png) | 1× | Background level fields behind renderer settings · approved |
| 13 · Sound search | 03 · Dialogs and feedback | `1254` | [13-sound-search.png](screens/13-sound-search.png) | 1× | Background level fields in the sound search workspace · approved |
| 14 · Partial export | 03 · Dialogs and feedback | `1412` | [14-partial-export.png](screens/14-partial-export.png) | 1× | Background level fields behind the partial result · approved |
| 15 · Practice Tracks — Minimum window | 02 · Dark and compact | `1570` | [15-practice-compact.png](screens/15-practice-compact.png) | 1× | Instrument Rules sits below Mix & renderer · implemented |
| 16 · Design foundations | 04 · Design foundations | `1690` | [16-foundations.png](screens/16-foundations.png) | 1× | Default shadcn fields · implemented |
| 17 · MuseScore import — Split defaults | 01 · Desktop workspaces | `2255` | [17-musescore-split.png](screens/17-musescore-split.png) | 1× | MuseScore defaults and editable export names · implemented |
| 18 · MuseScore import — Merge defaults | 01 · Desktop workspaces | `2368` | [18-musescore-merge.png](screens/18-musescore-merge.png) | 1× | Visibility groups; single-line entries; inline statuses; fixed merge footer; default shadcn fields · implemented |
| 19 · Export completed with mark warnings | 01 · Desktop workspaces | `2529` | [19-export-warning.png](screens/19-export-warning.png) | 1× | Editable export names in underlying Split preview · implemented |
| 20 · Default export filenames | 05 · Export destinations | `3106` | [20-export-filenames.png](screens/20-export-filenames.png) | 1× | — |
| 21 · Practice tracks — direct output | 05 · Export destinations | `2674` | [21-practice-direct-output.png](screens/21-practice-direct-output.png) | 1× | Background level fields behind the destination confirmation · approved |
| 22 · Existing tracks — overwrite | 05 · Export destinations | `2818` | [22-overwrite.png](screens/22-overwrite.png) | 1× | Background level fields behind the overwrite confirmation · approved |
| 23 · Existing tracks — clear folder | 05 · Export destinations | `2962` | [23-clear-folder.png](screens/23-clear-folder.png) | 1× | Background level fields behind the clear-folder confirmation · approved |
| 24 · Update available · Light | 06 · Update window | `3177` | [24-update-available-light.png](screens/24-update-available-light.png) | 2× | November 7 update controls · approved and implemented |
| 25 · Update available · Dark | 06 · Update window | `3189` | [25-update-available-dark.png](screens/25-update-available-dark.png) | 2× | November 7 update controls · approved and implemented |
| 26 · Installation disabled · Light | 06 · Update window | `3201` | [26-update-installation-disabled.png](screens/26-update-installation-disabled.png) | 2× | November 7 update controls · approved and implemented |
| 27 · Installation disabled · Dark | 06 · Update window | `4345` | [27-update-installation-disabled-dark.png](screens/27-update-installation-disabled-dark.png) | 2× | November 7 update controls · approved and implemented |
| 28 · Checking for updates · Light | 06 · Update window | `4361` | [28-update-checking.png](screens/28-update-checking.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 29 · Checking for updates · Dark | 06 · Update window | `4377` | [29-update-checking-dark.png](screens/29-update-checking-dark.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 30 · Up to date · Light | 06 · Update window | `4393` | [30-update-up-to-date.png](screens/30-update-up-to-date.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 31 · Up to date · Dark | 06 · Update window | `4409` | [31-update-up-to-date-dark.png](screens/31-update-up-to-date-dark.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 32 · Update check failed · Light | 06 · Update window | `4425` | [32-update-check-error.png](screens/32-update-check-error.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 33 · Update check failed · Dark | 06 · Update window | `4441` | [33-update-check-error-dark.png](screens/33-update-check-error-dark.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 34 · Downloading update · Light | 06 · Update window | `4457` | [34-update-downloading.png](screens/34-update-downloading.png) | 2× | Release notes above Downloading; no percentage; red destructive Cancel and outline Hide · approved and implemented |
| 35 · Downloading update · Dark | 06 · Update window | `4475` | [35-update-downloading-dark.png](screens/35-update-downloading-dark.png) | 2× | Release notes above Downloading; no percentage; red destructive Cancel and outline Hide · approved and implemented |
| 36 · Update ready · Light | 06 · Update window | `4493` | [36-update-ready.png](screens/36-update-ready.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 37 · Update ready · Dark | 06 · Update window | `4509` | [37-update-ready-dark.png](screens/37-update-ready-dark.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 38 · Installing update · Light | 06 · Update window | `4525` | [38-update-installing.png](screens/38-update-installing.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 39 · Installing update · Dark | 06 · Update window | `4541` | [39-update-installing-dark.png](screens/39-update-installing-dark.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 40 · Older channel version · Light | 06 · Update window | `4557` | [40-update-older-version.png](screens/40-update-older-version.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 41 · Older channel version · Dark | 06 · Update window | `4573` | [41-update-older-version-dark.png](screens/41-update-older-version-dark.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 42 · Confirm downgrade · Light | 06 · Update window | `4589` | [42-update-confirm-downgrade.png](screens/42-update-confirm-downgrade.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 43 · Confirm downgrade · Dark | 06 · Update window | `4605` | [43-update-confirm-downgrade-dark.png](screens/43-update-confirm-downgrade-dark.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 44 · Manual download required · Light | 06 · Update window | `4621` | [44-update-unsupported-install.png](screens/44-update-unsupported-install.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 45 · Manual download required · Dark | 06 · Update window | `4637` | [45-update-unsupported-install-dark.png](screens/45-update-unsupported-install-dark.png) | 2× | Persistent channel-aware updater · approved and implemented |
| 46 · Install on next start menu · Light | 06 · Update window | `4665` | [46-update-install-on-next-start-menu.png](screens/46-update-install-on-next-start-menu.png) | 2× | Deferred update installation · approved and implemented |
| 47 · Install on next start menu · Dark | 06 · Update window | `4684` | [47-update-install-on-next-start-menu-dark.png](screens/47-update-install-on-next-start-menu-dark.png) | 2× | Deferred update installation · approved and implemented |
| 48 · Background update download · Light | 06 · Update window | `4703` | [48-update-background-download.png](screens/48-update-background-download.png) | 2× | Release notes above Downloading; no percentage; red destructive Cancel and outline Hide · approved and implemented |
| 49 · Background update download · Dark | 06 · Update window | `4721` | [49-update-background-download-dark.png](screens/49-update-background-download-dark.png) | 2× | Release notes above Downloading; no percentage; red destructive Cancel and outline Hide · approved and implemented |
| 50 · Update scheduled for next start · Light | 06 · Update window | `4739` | [50-update-scheduled.png](screens/50-update-scheduled.png) | 2× | Deferred update installation · approved and implemented |
| 51 · Update scheduled for next start · Dark | 06 · Update window | `4755` | [51-update-scheduled-dark.png](screens/51-update-scheduled-dark.png) | 2× | Deferred update installation · approved and implemented |
| 52 · Match staves | 01 · Desktop workspaces | `4784` | [52-match-staves.png](screens/52-match-staves.png) | 1× | Step 2: review automatic pairs, edit, and export · approved |
| 53 · Match staves — Dark | 02 · Dark and compact | `4966` | [53-match-staves-dark.png](screens/53-match-staves-dark.png) | 1× | Dark palette for the staff matcher · approved |
| 54 · Match staves — Minimum window | 02 · Dark and compact | `5148` | [54-match-staves-compact.png](screens/54-match-staves-compact.png) | 1× | Three-pane layout at 760 × 560 · approved |
| 55 · Match staves — Drop target | 01 · Desktop workspaces | `5327` | [55-match-staves-drop-target.png](screens/55-match-staves-drop-target.png) | 1× | Active source and valid slot highlighted · approved |
| 56 · Match staves — No complete pairs | 01 · Desktop workspaces | `5518` | [56-match-staves-empty.png](screens/56-match-staves-empty.png) | 1× | Export disabled until a pair is complete · approved |
| 57 · Confirm dropped score versions | 03 · Dialogs and feedback | `5711` | [57-confirm-dropped-versions.png](screens/57-confirm-dropped-versions.png) | 1× | Step 1 for the two-file drop entry point · approved |
| 58 · Split instruments — Dark | 02 · Dark and compact | `5786` | [58-split-dark.png](screens/58-split-dark.png) | 1× | Dark palette for editable export names · implemented |
| 59 · Practice export — Debug files | 03 · Dialogs and feedback | `5978` | [59-practice-debug.png](screens/59-practice-debug.png) | 1× | Background level fields behind the debug result · approved |
| 60 · Practice export — Debug files after failure | 03 · Dialogs and feedback | `6168` | [60-practice-debug-stopped.png](screens/60-practice-debug-stopped.png) | 1× | Background level fields behind the stopped debug result · approved |
| 61 · Practice export — Debug files (Dark) | 02 · Dark and compact | `6358` | [61-practice-debug-dark.png](screens/61-practice-debug-dark.png) | 1× | Background level fields in the dark debug workspace · approved |
| 62 · Practice export — Debug files (Minimum window) | 02 · Dark and compact | `6530` | [62-practice-debug-compact.png](screens/62-practice-debug-compact.png) | 1× | Background level fields in the compact debug workspace · approved |
| 63 · Export in progress — Preparation | 03 · Dialogs and feedback | `6717` | [63-export-preparation.png](screens/63-export-preparation.png) | 1× | Background level fields behind the preparation dialog · approved |
| 64 · Instrument Rules | 07 · Instrument Rules | `7173` | [64-instrument-rules.png](screens/64-instrument-rules.png) | 1× | Separate resizable window with visibility and name previews at 862 × 674 · implemented |
| 65 · Instrument Rules — Dark | 07 · Instrument Rules | `7344` | [65-instrument-rules-dark.png](screens/65-instrument-rules-dark.png) | 1× | Separate window with a hidden-instrument rule in dark mode · implemented |
| 66 · Instrument Rules — Minimum window | 07 · Instrument Rules | `7517` | [66-instrument-rules-compact.png](screens/66-instrument-rules-compact.png) | 1× | Scrollable rule list and fixed footer at 724 × 528 · implemented |
| 67 · Practice Tracks — No score | 01 · Desktop workspaces | `8347` | [67-practice-no-score.png](screens/67-practice-no-score.png) | 1× | Instrument Rules at the top right of the centered empty-state card · implemented |
| 68 · Instrument Rules — Empty | 07 · Instrument Rules | `8378` | [68-instrument-rules-empty.png](screens/68-instrument-rules-empty.png) | 1× | Empty shared list, Add rule, and preview hint · implemented |
| 69 · Instrument Rules — Validation | 07 · Instrument Rules | `7663` | [69-instrument-rules-validation.png](screens/69-instrument-rules-validation.png) | 1× | Blocking validation, no-match preview, and non-blocking preset warning · implemented |
| 70 · Instrument Rules — Sound choices | 07 · Instrument Rules | `7834` | [70-instrument-rules-sounds.png](screens/70-instrument-rules-sounds.png) | 1× | Searchable presets, No change, and Use MuseScore Sound · implemented |
| 71 · Instrument Rules — Reordering | 07 · Instrument Rules | `8005` | [71-instrument-rules-reorder.png](screens/71-instrument-rules-reorder.png) | 1× | Dragging with an explicit drop position and visible move buttons · implemented |
| 72 · Instrument Rules — Match operators | 07 · Instrument Rules | `8176` | [72-instrument-rules-match-types.png](screens/72-instrument-rules-match-types.png) | 1× | Contains, Matches, Regex matches, Is visible, and Is hidden · implemented |
| 73 · Instrument Rules — Checkbox actions | 07 · Instrument Rules | `9093` | [73-instrument-rules-checkbox-actions.png](screens/73-instrument-rules-checkbox-actions.png) | 1× | No change, On, and Off in a checkbox default select · implemented |
