//! Opt-in Linux audio acceptance. Use a disposable profile, never real MuseScore preferences.
#![cfg(target_os = "linux")]

use practice_tracks::{export_tracks, PartSettings, PracticeOptions, PresetId, RendererConfig};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::AtomicBool;

const RATE: f64 = 24_000.0;

struct Native {
    root: tempfile::TempDir,
    ini: PathBuf,
    ffmpeg: PathBuf,
    renderer: RendererConfig,
    exports: usize,
}

impl Native {
    fn new() -> Self {
        let profile = absolute_env("SCOREWING_NATIVE_PROFILE")
            .canonicalize()
            .expect("Native profile directory must already exist");
        assert_ne!(
            profile,
            Path::new("/"),
            "A filesystem root is not a disposable native-test profile"
        );
        // Check canonical paths before creating directories or writing preferences.
        let home = absolute_env("HOME")
            .canonicalize()
            .expect("Disposable HOME must exist");
        let config = absolute_env("XDG_CONFIG_HOME")
            .canonicalize()
            .expect("Disposable XDG_CONFIG_HOME must exist");
        for path in [&home, &config] {
            assert!(
                path.starts_with(&profile),
                "HOME and XDG_CONFIG_HOME must be inside SCOREWING_NATIVE_PROFILE: {}",
                path.display()
            );
        }
        let renderer = RendererConfig {
            executable: Some(absolute_env("MUSESCORE_EXECUTABLE")),
            soundfont: Some(absolute_env("MUSESCORE_SOUNDFONT")),
        };
        let ffmpeg = absolute_env("FFMPEG_EXECUTABLE");
        let root = tempfile::Builder::new()
            .prefix("native-audio-")
            .tempdir_in(&profile)
            .unwrap();
        let ini = config.join("MuseScore/MuseScore4.ini");
        fs::create_dir_all(ini.parent().unwrap()).unwrap();
        assert!(
            ini.parent()
                .unwrap()
                .canonicalize()
                .unwrap()
                .starts_with(&profile),
            "MuseScore preference directory escaped the disposable profile"
        );
        assert!(
            !ini.symlink_metadata()
                .is_ok_and(|metadata| metadata.file_type().is_symlink()),
            "Refusing a symlink preference file"
        );
        Self {
            root,
            ini,
            ffmpeg,
            renderer,
            exports: 0,
        }
    }

    fn initial_preference(&self, value: Option<&str>) {
        fs::write(
            &self.ini,
            format!(
                "[application]\nscorewingNativeSentinel=preserve\n{}",
                value
                    .map(|v| format!("playback\\metronomeEnabled={v}\n"))
                    .unwrap_or_default()
            ),
        )
        .unwrap();
    }

    fn preference(&self) -> Option<String> {
        let text = fs::read_to_string(&self.ini).unwrap();
        assert!(
            text.contains("scorewingNativeSentinel=preserve"),
            "MuseScore lost unrelated preferences"
        );
        text.lines().find_map(|line| {
            line.strip_prefix("playback\\metronomeEnabled=")
                .map(str::to_owned)
        })
    }

    fn export(
        &mut self,
        source: &[u8],
        options: &PracticeOptions,
        original: Option<&str>,
    ) -> Vec<Vec<f32>> {
        self.initial_preference(original);
        self.exports += 1;
        let source_path = self
            .root
            .path()
            .join(format!("input-{}.mscx", self.exports));
        fs::write(&source_path, source).unwrap();
        let report = export_tracks(
            source,
            source_path.to_str().unwrap(),
            options,
            &self.renderer,
            self.root.path(),
            &self.root.path().join("recovery"),
            false,
            &AtomicBool::new(false),
            |_| {},
            |plan| plan.prepare(practice_tracks::OutputChoice::Overwrite),
        )
        .expect("Native export failed to start");
        assert!(!report.cancelled);
        assert!(
            report.error.is_none(),
            "Native export failed: {:?}",
            report.error
        );
        assert_eq!(
            self.preference().as_deref(),
            original,
            "Native export did not restore metronome preference"
        );
        assert!(!self
            .root
            .path()
            .join("recovery/musescore-metronome-recovery.json")
            .exists());
        assert_eq!(
            fs::read(source_path).unwrap(),
            source,
            "Original score changed"
        );
        assert_eq!(
            report.completed.len(),
            options.parts.iter().filter(|p| p.create_track).count()
                * (usize::from(options.include_whole_song) + options.section_keys.len())
        );
        report
            .completed
            .into_iter()
            .map(|track| {
                let decoded = Command::new(&self.ffmpeg)
                    .args(["-v", "error", "-i"])
                    .arg(track.path)
                    .args(["-f", "f32le", "-ac", "1", "-ar", "24000", "-"])
                    .output()
                    .expect("Cannot start FFmpeg");
                assert!(
                    decoded.status.success(),
                    "FFmpeg failed: {}",
                    String::from_utf8_lossy(&decoded.stderr)
                );
                assert_eq!(decoded.stdout.len() % 4, 0);
                let samples: Vec<_> = decoded
                    .stdout
                    .chunks_exact(4)
                    .map(|b| f32::from_le_bytes(b.try_into().unwrap()))
                    .collect();
                assert!(samples.len() > RATE as usize && samples.iter().all(|s| s.is_finite()));
                samples
            })
            .collect()
    }
}

fn absolute_env(name: &str) -> PathBuf {
    let value = PathBuf::from(
        std::env::var_os(name)
            .unwrap_or_else(|| panic!("Set {name} to run native audio acceptance")),
    );
    assert!(value.is_absolute(), "{name} must be absolute");
    value
}

fn options() -> PracticeOptions {
    PracticeOptions {
        include_whole_song: true,
        section_keys: vec![],
        tempo_percent: 100,
        parts: (1..=3)
            .map(|index| PartSettings {
                key: format!("part-{index}"),
                foreground_sound: Some(PresetId {
                    bank: 0,
                    program: 0,
                }),
                background_sound: Some(PresetId {
                    bank: 0,
                    program: 0,
                }),
                background_level_db: None,
                include_in_background: index < 3,
                create_track: index < 3,
            })
            .collect(),
        background_reduction_db: 6.0,
        metronome_enabled: false,
        metronome_db: 0.0,
    }
}

// Each part occupies distinct beats so its audio can be measured independently.
fn score(mode: &str) -> Vec<u8> {
    let mut xml = String::from("<museScore version=\"4.70\"><programVersion>4.7.5</programVersion><Score><Division>480</Division>");
    for index in 1..=3 {
        xml.push_str(&format!("<Part id=\"{index}\"><Staff id=\"{index}\"><StaffType group=\"pitched\"><name>stdNormal</name></StaffType></Staff>{}<trackName>Part {index}</trackName><Instrument id=\"piano\"><longName>Part {index}</longName><shortName>P{index}</shortName><trackName>Piano</trackName><instrumentId>keyboard.piano</instrumentId><Channel><program value=\"0\"/><synti>Fluid</synti></Channel></Instrument></Part>", if index == 3 { "<show>0</show>" } else { "" }));
    }
    for index in 0..3 {
        xml.push_str(&format!("<Staff id=\"{}\">", index + 1));
        for measure in 0..2 {
            xml.push_str("<Measure><voice>");
            if measure == 0 {
                xml.push_str("<Clef><concertClefType>G</concertClefType><transposingClefType>G</transposingClefType></Clef><TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig><Tempo><tempo>2</tempo><text>120</text></Tempo>");
            }
            if mode == "flat" && index == 0 {
                if measure == 0 {
                    xml.push_str("<Spanner type=\"HairPin\"><HairPin><subtype>0</subtype><veloChange>100</veloChange></HairPin><next><location><measures>1</measures></location></next></Spanner>");
                } else {
                    xml.push_str("<Spanner type=\"HairPin\"><prev><location><measures>-1</measures></location></prev></Spanner>");
                }
            }
            for beat in 0..4 {
                if mode == "silent" && index == 0 && measure == 0 && beat == 0 {
                    xml.push_str("<Harmony><root>14</root><extension>1</extension><name>7</name><play>1</play></Harmony>");
                }
                let note = match mode {
                    "silent" => index == 2,
                    "flat" => index == 0,
                    _ => (measure * 4 + beat) % 3 == index,
                };
                if note {
                    xml.push_str(&format!("<Dynamic><subtype>{}</subtype></Dynamic><Chord><durationType>quarter</durationType>{}<Note><pitch>{}</pitch><tpc>14</tpc><velocity>{}</velocity></Note></Chord>", if beat % 2 == 0 { "p" } else { "ff" }, if mode == "flat" && beat % 2 == 1 { "<Articulation><subtype>articAccentAbove</subtype></Articulation>" } else { "" }, 72 + index * 4, if beat % 2 == 0 { 15 } else { 120 }));
                } else {
                    xml.push_str("<Rest><durationType>quarter</durationType></Rest>");
                }
            }
            xml.push_str("</voice></Measure>");
        }
        xml.push_str("</Staff>");
    }
    xml.push_str("</Score></museScore>");
    xml.into_bytes()
}

fn timing_score() -> Vec<u8> {
    let mut root = scorewing_core::parse_xml(&score("silent"), "native timing fixture").unwrap();
    for staff in root
        .get_mut_child("Score")
        .unwrap()
        .children
        .iter_mut()
        .filter_map(scorewing_core::XMLNode::as_mut_element)
        .filter(|e| e.name == "Staff")
    {
        let measures = br#"<Staff>
          <Measure len="1/4"><irregular>1</irregular><voice><TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig><Tempo><tempo>2</tempo><text>120</text></Tempo><Rest><durationType>quarter</durationType></Rest></voice></Measure>
          <Measure><startRepeat/><voice><TimeSig><sigN>3</sigN><sigD>4</sigD></TimeSig><Tempo><tempo>2</tempo><text>120</text></Tempo><Rest><durationType>measure</durationType><duration>3/4</duration></Rest></voice></Measure>
          <Measure><endRepeat>2</endRepeat><voice><Tempo><tempo>1</tempo><text>60</text></Tempo><Rest><durationType>measure</durationType><duration>3/4</duration></Rest></voice></Measure>
        </Staff>"#;
        staff.children = scorewing_core::parse_xml(measures, "native timing measures")
            .unwrap()
            .children;
    }
    let mut bytes = Vec::new();
    root.write(&mut bytes).unwrap();
    bytes
}

fn rms(samples: &[f32], start: f64, end: f64) -> f64 {
    let a = (start * RATE).round() as usize;
    let b = (end * RATE).round() as usize;
    assert!(
        b <= samples.len() && a < b,
        "Audio shorter than measurement window {start}–{end}"
    );
    (samples[a..b]
        .iter()
        .map(|s| f64::from(*s).powi(2))
        .sum::<f64>()
        / (b - a) as f64)
        .sqrt()
}

fn db_ratio(first: f64, second: f64) -> f64 {
    assert!(first > 1e-8 && second > 1e-8, "Expected audible samples");
    20.0 * (first / second).log10()
}

fn correlation(first: &[f32], second: &[f32]) -> f64 {
    let a = &first[2400..9600];
    let b = &second[2400..9600];
    let product = a
        .iter()
        .zip(b)
        .map(|(x, y)| f64::from(*x) * f64::from(*y))
        .sum::<f64>();
    let energy = |s: &[f32]| s.iter().map(|x| f64::from(*x).powi(2)).sum::<f64>();
    product / (energy(a) * energy(b)).sqrt()
}

#[test]
#[ignore = "Requires MuseScore 4.7.x, MS Basic, FFmpeg, and an isolated Linux profile; see this test's environment checks"]
fn native_audio_acceptance() {
    let mut native = Native::new();
    let source = score("mix");
    let mut settings = options();
    let mixes = native.export(&source, &settings, Some("true"));
    let difference = db_ratio(rms(&mixes[0], 0.1, 0.3), rms(&mixes[1], 0.1, 0.3));
    assert!(
        (difference - 6.0).abs() < 0.2,
        "Foreground/background difference: {difference:.3} dB"
    );
    settings.parts.iter_mut().for_each(|p| {
        p.foreground_sound = Some(PresetId {
            bank: 0,
            program: 68,
        })
    });
    let sounds = native.export(&source, &settings, Some("false"));
    assert!(
        correlation(&sounds[0], &sounds[1]).abs() < 0.8,
        "Foreground/background sound assignment was ignored"
    );
    assert!(
        correlation(&mixes[0], &sounds[1]).abs() > 0.95,
        "Background did not retain its selected piano sound"
    );

    settings.parts.iter_mut().for_each(|p| {
        p.create_track = p.key == "part-3";
        p.include_in_background = false;
    });
    let selected_hidden = native.export(&source, &settings, None);
    assert!(
        rms(&selected_hidden[0], 1.1, 1.3) > 1e-5,
        "Explicitly selected hidden instrument is inaudible"
    );

    settings
        .parts
        .iter_mut()
        .for_each(|p| p.create_track = p.key == "part-1");
    let flat = native.export(&score("flat"), &settings, None);
    let levels: Vec<_> = (0..8)
        .map(|i| rms(&flat[0], i as f64 * 0.5 + 0.15, i as f64 * 0.5 + 0.35))
        .collect();
    let spread = db_ratio(
        levels.iter().copied().fold(0.0, f64::max),
        levels.iter().copied().fold(f64::INFINITY, f64::min),
    );
    assert!(
        spread < 1.0,
        "Dynamics/articulation volume remained audible: {spread:.3} dB"
    );

    let silent = score("silent");
    let mut clicks = None;
    for original in [Some("true"), Some("false"), None] {
        settings.metronome_enabled = false;
        let off = native.export(&silent, &settings, original);
        assert!(
            off[0].iter().all(|s| s.abs() < 1e-5),
            "Excluded hidden part or disabled native metronome leaked audio: max={}, attack={}, sustain={}",
            off[0].iter().fold(0.0_f32, |peak, sample| peak.max(sample.abs())),
            rms(&off[0], 0.01, 0.1), rms(&off[0], 0.15, 0.35)
        );
        settings.metronome_enabled = true;
        settings.metronome_db = 0.0;
        let mut on = native.export(&silent, &settings, original);
        assert!(rms(&on[0], 0.0, 3.5) > 1e-5, "Native metronome is silent");
        if clicks.is_none() {
            clicks = Some(on.remove(0));
        }
    }
    settings.metronome_db = -6.0;
    let quieter = native.export(&silent, &settings, None);
    let difference = db_ratio(
        rms(clicks.as_ref().unwrap(), 0.0, 3.5),
        rms(&quieter[0], 0.0, 3.5),
    );
    assert!(
        (difference - 6.0).abs() < 0.2,
        "Independent native metronome gain: {difference:.3} dB"
    );
    settings.metronome_db = 0.0;
    let timed = native.export(&timing_score(), &settings, None);
    // One-quarter pickup, then two repeated 3/4 bars at 120 and 60 BPM.
    let beats = [
        0.0, 0.5, 1.0, 1.5, 2.0, 3.0, 4.0, 5.0, 5.5, 6.0, 6.5, 7.5, 8.5,
    ];
    for beat in beats {
        let pulse = rms(&timed[0], beat + 0.01, beat + 0.1);
        let gap = rms(&timed[0], beat + 0.30, beat + 0.42);
        assert!(
            pulse > 1e-5 && pulse > gap * 2.0,
            "Native click timing failed at {beat:.1}s: pulse={pulse}, gap={gap}"
        );
    }
}

fn section_score(measures: &[String], multimeasure_rests: bool) -> Vec<u8> {
    let mut root = scorewing_core::parse_xml(&score("silent"), "section fixture").unwrap();
    let score = root.get_mut_child("Score").unwrap();
    if multimeasure_rests {
        let style = scorewing_core::parse_xml(
            b"<Style><createMultiMeasureRests>1</createMultiMeasureRests></Style>",
            "section style",
        )
        .unwrap();
        score.children.push(scorewing_core::XMLNode::Element(style));
    }
    for staff in score
        .children
        .iter_mut()
        .filter_map(scorewing_core::XMLNode::as_mut_element)
        .filter(|e| e.name == "Staff")
    {
        let xml = format!("<Staff>{}</Staff>", measures.join(""));
        staff.children = scorewing_core::parse_xml(xml.as_bytes(), "section measures")
            .unwrap()
            .children;
    }
    let mut bytes = vec![];
    root.write(&mut bytes).unwrap();
    bytes
}

fn section_settings(key: &str) -> PracticeOptions {
    let mut settings = options();
    settings.parts.iter_mut().for_each(|p| {
        p.create_track = p.key == "part-1";
        p.include_in_background = false;
    });
    settings.include_whole_song = false;
    settings.section_keys = vec![key.into()];
    settings
}

fn route_bar(number: usize, controls: &str) -> String {
    let pitches = [60, 62, 64, 65, 67, 69];
    // Native navigation expansion needs these annotations in the voice containing the notes.
    let (measure_controls, voice_controls) = match controls.split_once("<voice>") {
        Some((before, rest)) => {
            let (voice, after) = rest.split_once("</voice>").unwrap();
            (format!("{before}{after}"), voice)
        }
        None => (controls.into(), ""),
    };
    format!(
        "<Measure>{measure_controls}<voice>{voice_controls}<TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig><Tempo><tempo>2</tempo><text>120</text></Tempo><Chord><durationType>quarter</durationType><Note><pitch>{}</pitch><tpc>14</tpc></Note></Chord><Rest><durationType>half</durationType><dots>1</dots></Rest></voice></Measure>",
        pitches[number - 1]
    )
}

fn assert_audio_duration(label: &str, section: &[f32], reference: &[f32]) {
    assert!(
        (section.len() as f64 - reference.len() as f64).abs() < RATE * 0.1,
        "{label}: section duration differs from independently written score: {} vs {}",
        section.len(),
        reference.len()
    );
}

#[test]
#[ignore = "Requires MuseScore 4.7.x, MS Basic, FFmpeg, and an isolated Linux profile"]
fn native_export_tempo_scales_default_and_written_rates_in_whole_song_and_section() {
    let mut profile = Native::new();
    let part = |bar, marking: &str| {
        route_bar(bar, &format!("<voice>{marking}</voice>"))
            .replace("<Tempo><tempo>2</tempo><text>120</text></Tempo>", "")
    };
    let tempo = |beats_per_second| {
        format!("<Tempo><tempo>{beats_per_second}</tempo><followText>0</followText><text>Tempo</text></Tempo>")
    };
    let rehearsal = "<RehearsalMark><text>A</text></RehearsalMark>";
    let source = section_score(
        &[
            part(1, ""),
            part(2, &tempo(1.0)),
            part(3, rehearsal),
            part(4, &tempo(2.5)),
        ],
        false,
    );
    let reference = section_score(
        &[
            part(1, &tempo(1.5)),
            part(2, &tempo(0.75)),
            part(3, rehearsal),
            part(4, &tempo(1.875)),
        ],
        false,
    );
    let mut settings = section_settings("measure-3");
    settings.include_whole_song = true;
    settings.metronome_enabled = true;
    settings.tempo_percent = 75;
    let rendered = profile.export(&source, &settings, Some("false"));
    settings.tempo_percent = 100;
    let expected = profile.export(&reference, &settings, Some("false"));
    for (name, (actual, expected)) in ["Whole song", "Rehearsal section"]
        .into_iter()
        .zip(rendered.iter().zip(&expected))
    {
        assert_audio_duration(name, actual, expected);
        assert!(correlation(actual, expected) > 0.95, "{name} audio differs");
    }
}

#[test]
#[ignore = "Requires MuseScore 4.7.x, MS Basic, FFmpeg, and an isolated Linux profile"]
fn native_export_tempo_scales_follow_text_and_gradual_changes() {
    let mut profile = Native::new();
    let source = include_bytes!("fixtures/tempo-changes.mscx");
    // Independent 75% reference: explicit default and rewritten absolute rates.
    // The ritardando's relative factor and all displayed tempo labels stay intact.
    let reference = std::str::from_utf8(source)
        .unwrap()
        .replacen(
            "<Measure><voice>",
            "<Measure><voice><Tempo><tempo>1.5</tempo><followText>0</followText><visible>0</visible><text>120</text></Tempo>",
            1,
        )
        .replace("<tempo>2.716667</tempo>", "<tempo>2.03750025</tempo>")
        .replace("<tempo>1.6</tempo>", "<tempo>1.2</tempo>")
        .replace("<tempo>2.166667</tempo>", "<tempo>1.62500025</tempo>")
        .replace("<followText>1</followText>", "<followText>0</followText>");
    let mut settings = options();
    settings.parts.truncate(1);
    settings.metronome_enabled = true;
    settings.tempo_percent = 75;
    let actual = profile.export(source, &settings, Some("false"));
    settings.tempo_percent = 100;
    let expected = profile.export(reference.as_bytes(), &settings, Some("false"));
    assert_audio_duration("Tempo changes with ritardando", &actual[0], &expected[0]);
    assert!(
        correlation(&actual[0], &expected[0]) > 0.95,
        "Scaled tempo-change audio differs from the independent reference"
    );
}

#[test]
#[ignore = "Requires MuseScore 4.7.x, MS Basic, FFmpeg, and an isolated Linux profile"]
fn native_rehearsal_sections_follow_played_navigation() {
    let mut native = Native::new();
    let mark_a = "<voice><RehearsalMark><text>A</text></RehearsalMark></voice>";
    let mark_b = "<voice><RehearsalMark><text>B</text></RehearsalMark></voice>";
    let mark_c = "<voice><RehearsalMark><text>C</text></RehearsalMark></voice>";
    let segno = "<Marker><label>segno</label><text>Segno</text></Marker>";
    let fine = "<Marker><label>fine</label><text>Fine</text></Marker>";
    let to_coda = "<Marker><label>tocoda</label><text>To Coda</text></Marker>";
    let coda = "<Marker><label>coda</label><text>Coda</text></Marker>";
    let dc = "<Jump><jumpTo>start</jumpTo><playUntil>end</playUntil><continueAt/></Jump>";
    let ds = "<Jump><jumpTo>segno</jumpTo><playUntil>end</playUntil><continueAt/></Jump>";
    let dc_fine = "<Jump><jumpTo>start</jumpTo><playUntil>fine</playUntil><continueAt/></Jump>";
    let ds_coda = "<Jump><jumpTo>segno</jumpTo><playUntil>tocoda</playUntil><continueAt>coda</continueAt></Jump>";
    let first_ending = r#"<voice><Spanner type="Volta"><Volta><endings>1</endings></Volta><next><location><measures>1</measures></location></next></Spanner></voice>"#;
    let first_ending_end = r#"<voice><Spanner type="Volta"><prev><location><measures>-1</measures></location></prev></Spanner></voice>"#;
    let cases = [
        (
            "backward repeat exits B into exactly two bars of A",
            vec![
                format!("{mark_a}<startRepeat/>"),
                "".into(),
                mark_b.into(),
                "<endRepeat>2</endRepeat>".into(),
                mark_c.into(),
            ],
            "measure-3",
            vec![3, 4, 1, 2],
        ),
        (
            "internal repeat and first ending finish before two-bar tail",
            vec![
                format!("{mark_a}<startRepeat/>"),
                format!("{first_ending}<endRepeat>2</endRepeat>"),
                first_ending_end.into(),
                mark_b.into(),
                mark_c.into(),
                "".into(),
            ],
            "measure-1",
            vec![1, 2, 1, 3, 4, 5],
        ),
        (
            "D.C. exits B into A",
            vec![
                mark_a.into(),
                "".into(),
                mark_b.into(),
                dc.into(),
                mark_c.into(),
            ],
            "measure-3",
            vec![3, 4, 1, 2],
        ),
        (
            "D.S. uses the segno target",
            vec![
                "".into(),
                format!("{mark_a}{segno}"),
                mark_b.into(),
                ds.into(),
                mark_c.into(),
            ],
            "measure-3",
            vec![3, 4, 2, 3],
        ),
        (
            "D.S. al Coda follows the coda during the two-bar tail",
            vec![
                format!("{mark_a}{segno}{to_coda}"),
                "".into(),
                mark_b.into(),
                ds_coda.into(),
                format!("{mark_c}{coda}"),
                "".into(),
            ],
            "measure-3",
            vec![3, 4, 1, 5],
        ),
        (
            "D.C. al Fine clamps the tail after one bar",
            vec![
                format!("{mark_a}{fine}"),
                "".into(),
                mark_b.into(),
                dc_fine.into(),
                mark_c.into(),
            ],
            "measure-3",
            vec![3, 4, 1],
        ),
        (
            "last section clamps at playback end",
            vec![mark_a.into(), "".into(), mark_b.into(), "".into()],
            "measure-3",
            vec![3, 4],
        ),
    ];
    for (label, controls, key, expected) in cases {
        eprintln!("Native section route: {label}");
        let source = section_score(
            &controls
                .iter()
                .enumerate()
                .map(|(i, c)| route_bar(i + 1, c))
                .collect::<Vec<_>>(),
            false,
        );
        let mut settings = section_settings(key);
        let section = native.export(&source, &settings, None).remove(0);
        // Explicit expected routes are independent of the production mapping and range helpers.
        let reference_score = section_score(
            &expected
                .iter()
                .map(|&bar| route_bar(bar, ""))
                .collect::<Vec<_>>(),
            false,
        );
        settings.include_whole_song = true;
        settings.section_keys.clear();
        eprintln!("Native reference route: {label}");
        let reference = native.export(&reference_score, &settings, None).remove(0);
        assert_audio_duration(label, &section, &reference);
        for (played, written) in expected.iter().enumerate() {
            let offset = played * (2.0 * RATE) as usize;
            let similarity = correlation(&section[offset..], &reference[offset..]);
            assert!(
                similarity > 0.98,
                "{label}: played bar {} should be written bar {written}, correlation={similarity}",
                played + 1
            );
        }
    }
}

#[test]
#[ignore = "Requires MuseScore 4.7.x, MS Basic, FFmpeg, and an isolated Linux profile"]
fn native_rehearsal_sections_with_chord_symbols_and_duplicate_labels() {
    let mut native = Native::new();
    let mark = "<RehearsalMark><text>Refrain</text></RehearsalMark>";
    let harmony = "<Harmony><harmonyInfo><root>12</root><name>m</name></harmonyInfo></Harmony>";
    let source = section_score(
        &(1..=4)
            .map(|bar| {
                let repeat = if bar == 2 {
                    "<endRepeat>2</endRepeat>"
                } else {
                    ""
                };
                let label = if bar == 1 || bar == 3 { mark } else { "" };
                route_bar(bar, &format!("{repeat}<voice>{label}{harmony}</voice>"))
            })
            .collect::<Vec<_>>(),
        false,
    );
    let mut settings = section_settings("measure-1");
    settings.include_whole_song = true;
    settings.section_keys.push("measure-3".into());
    let tracks = native.export(&source, &settings, None);
    settings.section_keys.clear();
    for (index, route) in [
        (0, vec![1, 2, 1, 2, 3, 4]),
        (1, vec![1, 2, 1, 2, 3, 4]),
        (2, vec![3, 4]),
    ] {
        let reference = section_score(
            &route
                .iter()
                .map(|&bar| route_bar(bar, ""))
                .collect::<Vec<_>>(),
            false,
        );
        let reference = native.export(&reference, &settings, None).remove(0);
        assert_audio_duration(
            "chord symbols and duplicate labels",
            &tracks[index],
            &reference,
        );
        let similarity = correlation(&tracks[index], &reference);
        assert!(
            similarity > 0.98,
            "Chord symbols changed practice audio: {similarity}"
        );
    }
}

#[test]
#[ignore = "Requires MuseScore 4.7.x, MS Basic, FFmpeg, and an isolated Linux profile"]
fn native_rehearsal_sections_restore_inherited_tempo_on_navigation() {
    let mut native = Native::new();
    let tempo_120 = "<Tempo><tempo>2</tempo><text>120</text></Tempo>";
    let tempo_180 = "<Tempo><tempo>3</tempo><text>180</text></Tempo>";
    let mark_a = "<voice><RehearsalMark><text>A</text></RehearsalMark></voice>";
    let mark_b = "<voice><RehearsalMark><text>B</text></RehearsalMark></voice>";
    let mark_c = "<voice><RehearsalMark><text>C</text></RehearsalMark></voice>";
    let cases = [
        (
            "internal repeat restores inherited 120 BPM before returning to 180 BPM",
            true,
            format!("{mark_a}<startRepeat/>"),
            "<endRepeat>2</endRepeat>".into(),
            mark_b.to_owned(),
            "measure-2",
            vec![(2, 2), (3, 3), (2, 2), (3, 3), (4, 3), (5, 3)],
        ),
        (
            "D.S. restores implicit default 120 BPM within the two-bar tail",
            false,
            format!("{mark_a}<Marker><label>segno</label><text>Segno</text></Marker>"),
            format!("{mark_b}<Marker><label>fine</label><text>Fine</text></Marker>"),
            "<Jump><jumpTo>segno</jumpTo><playUntil>fine</playUntil><continueAt/></Jump>".into(),
            "measure-3",
            vec![(3, 3), (4, 3), (2, 2), (3, 3)],
        ),
    ];
    for (label, explicit_initial_tempo, target, outgoing, fourth, key, expected) in cases {
        eprintln!("Native section tempo: {label}");
        let source = section_score(
            &[
                route_bar(1, "").replace(
                    tempo_120,
                    if explicit_initial_tempo {
                        tempo_120
                    } else {
                        ""
                    },
                ),
                route_bar(2, &target).replace(tempo_120, ""),
                route_bar(3, &outgoing).replace(tempo_120, tempo_180),
                route_bar(4, &fourth).replace(tempo_120, ""),
                route_bar(5, mark_c).replace(tempo_120, ""),
            ],
            false,
        );
        let mut settings = section_settings(key);
        settings.metronome_enabled = true;
        let section = native.export(&source, &settings, None).remove(0);
        // Every reference bar declares its independently expected effective tempo.
        let reference_score = section_score(
            &expected
                .iter()
                .map(|&(bar, tempo)| {
                    route_bar(bar, "")
                        .replace(tempo_120, if tempo == 2 { tempo_120 } else { tempo_180 })
                })
                .collect::<Vec<_>>(),
            false,
        );
        settings.include_whole_song = true;
        settings.section_keys.clear();
        eprintln!("Native reference tempo: {label}");
        let reference = native.export(&reference_score, &settings, None).remove(0);
        assert_audio_duration(label, &section, &reference);
        let mut elapsed = 0.0;
        for (played, &(written, tempo)) in expected.iter().enumerate() {
            let offset = (elapsed * RATE).round() as usize;
            let similarity = correlation(&section[offset..], &reference[offset..]);
            assert!(similarity > 0.98,
                "{label}: played bar {} should be written bar {written} at {} BPM, correlation={similarity}",
                played + 1, tempo * 60);
            elapsed += 4.0 / f64::from(tempo);
        }
    }
}

#[test]
#[ignore = "Requires MuseScore 4.7.x, MS Basic, FFmpeg, and an isolated Linux profile"]
fn native_rehearsal_sections_match_standalone_score() {
    let mut native = Native::new();
    let initial = "<TimeSig><sigN>3</sigN><sigD>4</sigD></TimeSig><KeySig><concertKey>2</concertKey></KeySig><Tempo><tempo>1</tempo><text>60</text></Tempo>";
    let tie_start = r#"<Spanner type="Tie"><Tie/><next><location><measures>1</measures><fractions>-1/2</fractions></location></next></Spanner>"#;
    let tie_end = r#"<Spanner type="Tie"><prev><location><measures>-1</measures><fractions>1/2</fractions></location></prev></Spanner>"#;
    let note = |duration: &str, pitch: usize, tie: &str| {
        format!("<Chord><durationType>{duration}</durationType><Note><pitch>{pitch}</pitch><tpc>18</tpc>{tie}</Note></Chord>")
    };
    let rest = "<Rest><durationType>half</durationType></Rest>";
    let at_a = |initial: &str, tie: &str| {
        format!("<Measure><voice>{initial}<RehearsalMark><text>A</text></RehearsalMark>{}{rest}</voice></Measure>", note("quarter", 64, tie))
    };
    let before_b = format!(
        "<Measure><voice>{rest}{}</voice></Measure>",
        note("quarter", 64, tie_start)
    );
    let at_b = format!("<Measure><voice><RehearsalMark><text>B</text></RehearsalMark><TimeSig><sigN>2</sigN><sigD>4</sigD></TimeSig><Tempo><tempo>3</tempo><text>180</text></Tempo>{}</voice></Measure>", note("half", 64, tie_end));
    let source = section_score(&[
        "<Measure len=\"1/4\"><irregular>1</irregular><voice><TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig><Rest><durationType>quarter</durationType></Rest></voice></Measure>".into(),
        format!("<Measure><voice>{initial}<Rest><durationType>measure</durationType><duration>3/4</duration></Rest></voice></Measure>"),
        "<Measure><voice><Rest><durationType>measure</durationType><duration>3/4</duration></Rest></voice></Measure>".into(),
        format!("<Measure><voice>{rest}{}</voice></Measure>", note("quarter", 64, tie_start)),
        at_a("", tie_end),
        before_b.clone(),
        at_b.clone(),
        format!("<Measure><voice>{}</voice></Measure>", note("half", 72, tie_start)),
        format!("<Measure><voice><RehearsalMark><text>C</text></RehearsalMark>{}</voice></Measure>", note("half", 72, tie_end)),
    ], true);
    let archive = practice_tracks::ScoreArchive::read_bytes(&source, "sections").unwrap();
    let sections = archive.rehearsal_sections().unwrap();
    assert_eq!(
        sections
            .iter()
            .map(|s| (s.name.as_str(), s.start_measure, s.end_measure))
            .collect::<Vec<_>>(),
        [("Intro", 1, 4), ("A", 5, 6), ("B", 7, 8), ("C", 9, 9)]
    );
    let mut settings = section_settings("measure-5");
    settings.metronome_enabled = true;
    let section = native.export(&source, &settings, None).remove(0);
    settings.include_whole_song = true;
    settings.section_keys.clear();
    // Written bars 5, 6, 7, 8: repair the entry/exit ties, retaining the internal tie.
    let reference_score = section_score(
        &[
            at_a(initial, ""),
            before_b,
            at_b,
            format!("<Measure><voice>{}</voice></Measure>", note("half", 72, "")),
        ],
        false,
    );
    let reference = native.export(&reference_score, &settings, None).remove(0);
    assert_audio_duration(
        "pickup, multimeasure rests, tempo and ties",
        &section,
        &reference,
    );
    for beat in [1.0, 2.0, 3.0, 4.0] {
        let pulse = rms(&section, beat + 0.01, beat + 0.1);
        let gap = rms(&section, beat + 0.3, beat + 0.42);
        assert!(
            pulse > 1e-5 && pulse > gap * 2.0,
            "Section lost inherited 60 BPM at {beat}s"
        );
    }
    let similarity = correlation(&section, &reference);
    assert!(similarity > 0.99,
        "Section start differs from standalone score: correlation={similarity}, section rms={}, reference rms={}",
        rms(&section, 0.1, 0.3), rms(&reference, 0.1, 0.3));
    for (start, end) in [(5.1, 5.3), (6.01, 6.1), (6.8, 6.9), (7.4, 7.6)] {
        let difference = db_ratio(rms(&section, start, end), rms(&reference, start, end));
        assert!(
            difference.abs() < 0.2,
            "Section note/decay differs from standalone score at {start}s: {difference} dB"
        );
    }
    assert!(
        rms(&section, 7.4, 7.6) > 1e-6,
        "Final sound was cut off before its natural decay"
    );
}
