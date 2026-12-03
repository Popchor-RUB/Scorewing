# Validation

Rust unit/integration tests cover musical timing, transformations, file safety, CLI behavior, desktop sessions, and practice-track preparation and export. Frontend tests cover arranging and practice-track workflows. The MusicXML engine's former Python test scenarios are covered directly in Rust; its reference implementation and parity driver have been removed. The separately supplied MuseScore practice-track reference is not a runtime dependency.

| Coverage | Rust test location |
| --- | --- |
| Exact timing, chords, slicing, relationship styles, invalid scores | `crates/scorewing-core/src/model.rs` unit tests |
| Plain/compressed roundtrips, archive safety, schema validation, atomic output protection | `crates/scorewing-core/src/io.rs` unit tests |
| Split ordering, voice/chord sharing, ties/slurs, annotations, metadata and identifiers | `crates/scorewing-core/tests/split.rs` |
| Merge ordering, rhythms, rests, lyrics, instruments, compatibility and relationships | `crates/scorewing-core/tests/merge.rs` |
| CLI split/merge roundtrips, mixed name/position selectors, invalid groups and file protection | `crates/scorewing-cli/tests/cli.rs` |
| MuseScore archives, MS Basic presets, sound roles, membership, normalization, fixed dynamics and native metronome configuration | `crates/practice-tracks/src/archive.rs` and `catalog.rs` unit tests |
| Renderer failures/timeouts, partial results, atomic publication, metronome preference locking/restoration/crash recovery | Practice-track renderer, service and preference unit tests using isolated fake stores |
| Rehearsal discovery, written-to-played mapping validation, first-arrival selection, internal repeats, two-measure transition tails and playback-end clamping | Practice-track archive section unit tests and service regression tests |
| Opt-in real MuseScore MP3 gain, sound roles, dynamics, excluded-part silence and built-in metronome audio/restoration | `crates/practice-tracks/tests/native.rs` |

Before removing the reference suite, the expanded Rust workspace tests passed alongside all 73 Python reference cases and 42 Rust-engine parity cases. Equivalent assertions extend existing Rust tests where possible rather than duplicating each Python test function. Ambiguous ties/slurs retain the current Rust warning-and-export behavior. Archive path tests exercise raw member names directly, replacing the Python-specific separator monkeypatch.

```sh
tools/devcontainer.sh run bash tools/check.sh
```

The shared engine embeds the official MusicXML 4.0 schemas, with imports restricted to local bundled files. Output validation requires no Python installation and no network access. Schema licensing and provenance remain alongside the schema files.

CI builds native artifacts for Linux x64 and Windows x64, plus universal macOS artifacts for Intel and Apple Silicon. macOS artifacts are signed and notarized only when the Apple credentials are configured. CI verifies both macOS architecture slices with `lipo`; tests and CLI smoke checks execute on the macOS runner's native architecture. Native builds and interactive GUI behavior on platforms unavailable locally must be verified on their target hosts; a configured workflow alone does not establish that those builds passed.

CI caches Cargo downloads and compiled Rust dependencies between runs. Linux also caches workspace build output: `SCOREWING_CACHE_DIR` tells `tools/devcontainer.sh` to mount directories restored by GitHub Actions instead of local named volumes. Native jobs use `Swatinem/rust-cache`. Cache keys separate platforms and build environments, with Linux fallback keys allowing unchanged dependencies to survive lockfile updates. Cargo still decides what must be rebuilt, and all checks and packaging steps run on every execution. The first run or an evicted cache requires a full build; Linux container images and native XML dependencies are still built on each runner.

Release checks use `otool -arch all -L` on macOS, `readelf -d` on Linux, and LLVM's PE import inspection on Windows to reject shared application dependencies in both CLI and desktop executables. macOS inspects both architecture slices and permits only system framework/library paths (and rejects libxml2 even there); Windows permits system DLLs without a dynamic Visual C++ runtime; Linux permits the C runtime and, for the desktop only, GTK/WebKitGTK integration libraries. Linux platform libraries may themselves depend on the system libxml2; our executables must not import it directly. `node --test tools/check-linkage.test.mjs` covers missing-libxml2 regressions and rejects unrecognized inspection output. `tools/universal-macos.test.mjs` checks CMake argument forwarding, checksum-failure handling, and CLI architecture combination using isolated command stubs.

The automated gate runs Rust workspace tests, frontend workflow tests and type checking, formatting, strict workspace Clippy checks, release builds, and linkage inspection. Earlier manual validation launched the release app under Xvfb and its real native Open dialog loaded the existing four-instrument sample. DOM tests additionally simulate native file-drop and export-dialog responses.

Inputs used in previous manual musical inspection are not committed. No page-by-page engraving review, playback check, signing, or notarization is claimed by the automated suite.

## Native practice-track audio checks

The ignored Linux acceptance test requires MuseScore Studio 4.7.x, the matching installed MS Basic SoundFont, and FFmpeg. It measures decoded MP3 audio and verifies the native metronome preference is restored for initially enabled, disabled, and absent values. It passed with the official MuseScore 4.7.5 AppImage and bundled MS Basic, including foreground/background gain, distinct sounds, fixed dynamics, excluded-note/chord-symbol silence, and metronome timing through pickups, tempo/meter changes, and repeats. These checks must run in a disposable profile: the test checks canonical HOME and XDG_CONFIG_HOME paths before writing preferences and refuses preference symlinks.

```sh
practice_profile=$(mktemp -d)
mkdir -p "$practice_profile/home" "$practice_profile/config"
SCOREWING_NATIVE_PROFILE="$practice_profile" \
HOME="$practice_profile/home" XDG_CONFIG_HOME="$practice_profile/config" \
MUSESCORE_EXECUTABLE=/absolute/path/to/MuseScore \
MUSESCORE_SOUNDFONT="/absolute/path/to/MS Basic.sf3" \
FFMPEG_EXECUTABLE="$(command -v ffmpeg)" \
MU_QT_QPA_PLATFORM=offscreen QT_QPA_PLATFORM=offscreen \
cargo test -p practice-tracks --test native --locked -- --ignored --nocapture
```

GUI installations retain their ordinary display environment; the two Qt platform overrides above are for this headless test. Native Windows/macOS rendering and preference restoration require verification on their respective hosts. Windows renderer code can be type-checked against the Windows APIs, but that alone does not establish native process cleanup or audio compatibility.

The practice tempo tests render MP3s at 75% and compare them against independently written 100% reference scores. They cover the implicit 120 BPM opening, multiple written rates, a section's inherited rate, `followText=1` markings, a hidden tempo, a relative ritardando, the built-in metronome, and unchanged source bytes. Both tests passed in Podman on Linux with the official MuseScore 4.7.0 and 4.7.7 AppImages after replacing the runtime tempo plugin with numeric scaling in the temporary score. Archive roundtrip coverage checks every tempo at 10%, 50%, 75%, 100%, 200%, and 300%, including excerpt markings and unchanged display text; 100% leaves tempo XML untouched. Legacy Windows/macOS plugin-preference recovery remains supported.

The independently authored four-measure fixture is `crates/practice-tracks/tests/fixtures/tempo-changes.mscx`; it contains only repeated whole-note C's and representative tempo controls, not music from the privately supplied score. The supplied score's whole song and first rehearsal section exported successfully at 75% with MuseScore 4.7.0, with its source bytes unchanged. A direct export with the old runtime plugin did not reproduce the reported crash on this Linux setup; the original crashing platform is not verified.

Rehearsal-section regressions use independently expected playback sequences and
standalone scores. The required native coverage includes first arrival at the selected
mark, repeats within its written range, a repeat back to a previous section, numbered
endings, D.C./D.S./Coda/Fine, and navigation during the two played measures after the
first exit. Tracks stop sooner at playback end or Fine, without padding. Pickups and
other partial measures count as individual played measures; multimeasure rests must
map to the same expanded measure order as MuseScore playback positions.

Native section checks also cover inherited tempo and meter, immediate playback, ties
crossing both extraction boundaries, and natural decay after the transition tail.
All three section tests passed together with MuseScore 4.7.0 on Linux: seven
navigation/audio cases, the standalone pickup/rest/tempo/tie reference, and
independent internal-repeat/D.S. references proving inherited/default tempo
restoration at playback jumps. The existing general native audio acceptance test
passed separately. Navigation fixtures keep controls and notes in the same primary
voice; an empty primary voice caused a native expansion crash during fixture development.
A previous MuseScore 4.7.0 region check verified inclusive measure boundaries,
all-staff selection, inherited key signature and part identity. Native region export
drops earlier tempo annotations and retains external tie references; section preparation
repairs both before applying the existing instrument mixes. Native unrolling also
omits inherited tempo at jump destinations; playback preparation restores its
normalized numeric rate, including default 120 BPM before any tempo mark. Native
timing checks confirmed key and meter are already restored by expansion.
The chord-symbol regression also passed with MuseScore 4.7.0 on Linux, comparing
whole-song and section audio with explicit playback references and repeated
section labels. A supplied 116-measure, 13-instrument score reproduced a SIGSEGV
in native repeat expansion before the fix. With chord symbols removed only from
the temporary playback copy, its whole song and all 11 sections exported 12 MP3s
for one instrument without errors; the source bytes remained unchanged. Archive
unit coverage checks preservation of notes, ties, navigation and timing offsets.
Skipping the ignored native
suite does not establish playback correctness. Frontend workflow tests retain the
written measure labels and verify the explanation of repeats, jumps and transition tails.
