# Regression scores

## Master score with an excerpt

`master-with-excerpt.mscz` is an independently authored MuseScore 4 archive
containing one piano, one measure, and one whole-note C. Its container metadata
lists an excerpt before the master score, alongside separate style files:

- `Excerpts/Piano/Piano.mscx` — the part score, named “Piano excerpt”.
- `Excerpts/Piano/Piano.mss` — the part style.
- `score.mscx` — the master score, named “Piano”.
- `score_style.mss` — the master style.

This reproduces master-score selection when MuseScore lists extracted parts as
rootfiles. The regression also checks that saving preserves the excerpt, styles,
and container metadata. No music, lyrics, metadata, or identifiers from the
privately supplied score are included.

## Tempo changes

`tempo-changes.mscx` is an independently authored four-measure score: one piano
playing repeated whole-note C's, with an implicit opening tempo, three explicit
tempo changes, a hidden tempo marking, and a ritardando.

It models tempo controls found in a privately supplied score, without reproducing
its music, lyrics, metadata, or identifiers. The supplied score is not a fixture.
