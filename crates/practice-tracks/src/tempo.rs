//! Per-render MuseScore runtime tempo scaling.
use crate::{preferences::MetronomePreference, renderer, Result};
use std::ffi::OsString;
use std::path::Path;
use std::sync::atomic::AtomicBool;

pub(crate) struct RenderTempo {
    percent: u16,
    #[cfg(any(target_os = "macos", target_os = "windows"))]
    plugins: Option<tempfile::TempDir>,
}

impl RenderTempo {
    pub(crate) fn prepare(percent: u16, preference: &mut MetronomePreference) -> Result<Self> {
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        let _ = preference;
        #[cfg(any(target_os = "macos", target_os = "windows"))]
        let plugins = if percent == 100 {
            None
        } else {
            let directory = tempfile::Builder::new()
                .prefix("scorewing-tempo-")
                .tempdir()
                .map_err(|error| {
                    format!("Cannot create a private tempo plugin directory: {error}")
                })?;
            preference.set_plugin_path(directory.path())?;
            Some(directory)
        };
        Ok(Self {
            percent,
            #[cfg(any(target_os = "macos", target_os = "windows"))]
            plugins,
        })
    }

    pub(crate) fn render(
        &self,
        executable: &Path,
        arguments: &[OsString],
        track_dir: &Path,
        cancelled: &AtomicBool,
    ) -> Result<()> {
        if self.percent == 100 {
            renderer::run(
                executable,
                arguments,
                renderer::CONVERSION_TIMEOUT,
                cancelled,
            )?;
            return Ok(());
        }
        #[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
        {
            self.render_scaled(executable, arguments, track_dir, cancelled)
        }

        #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
        Err("Tempo scaling is not supported on this platform.".into())
    }

    #[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
    fn render_scaled(
        &self,
        executable: &Path,
        arguments: &[OsString],
        track_dir: &Path,
        cancelled: &AtomicBool,
    ) -> Result<()> {
        use std::fs;
        let track_dir = std::path::absolute(track_dir)
            .map_err(|e| format!("Cannot access render staging folder: {e}"))?;
        #[cfg(target_os = "linux")]
        let (plugins, filename, config_dir) = {
            let plugins = track_dir.join("plugins");
            let config = track_dir.join("config");
            fs::create_dir(&plugins)
                .map_err(|e| format!("Cannot create tempo plugin folder: {e}"))?;
            crate::preferences::isolated_plugin_config(&config, &plugins)?;
            (plugins, "temposcale.qml".to_owned(), Some(config))
        };
        #[cfg(any(target_os = "macos", target_os = "windows"))]
        let (plugins, filename, config_dir) = {
            let plugins = self
                .plugins
                .as_ref()
                .ok_or("Missing tempo plugin folder.")?;
            let track = track_dir
                .file_name()
                .and_then(|name| name.to_str())
                .ok_or("Invalid track staging folder name.")?;
            (
                plugins.path().to_path_buf(),
                format!("temposcale-{track}.qml"),
                None::<std::path::PathBuf>,
            )
        };
        let marker = track_dir.join("applied.ini");
        let marker_text = marker
            .to_str()
            .ok_or("Tempo acknowledgement path must be valid UTF-8.")?;
        let marker_qml = serde_json::to_string(marker_text).map_err(|e| e.to_string())?;
        let multiplier = f64::from(self.percent) / 100.0;
        let plugin = format!(
            r#"import QtQuick 2.15
import MuseScore 3.0
import MuseScore.Playback 1.0
MuseScore {{
    title: "ScoreWing Tempo"
    version: "1.0"
    requiresScore: true
    PlaybackToolBarModel {{ id: playbackModel }}
    Settings {{ id: acknowledgement; fileName: {marker_qml} }}
    onRun: {{
        playbackModel.tempoMultiplier = {multiplier}
        acknowledgement.setValue("applied", String(playbackModel.tempoMultiplier))
        acknowledgement.sync()
    }}
}}
"#
        );
        let plugin_path = plugins.join(&filename);
        // Other workers may scan the directory as this file is written.
        let pending_plugin = plugins.join(format!("{filename}.tmp"));
        fs::write(&pending_plugin, plugin)
            .and_then(|()| fs::rename(&pending_plugin, &plugin_path))
            .map_err(|e| format!("Cannot write tempo plugin: {e}"))?;
        let mut args = arguments.to_vec();
        args.extend([
            OsString::from("--extension"),
            OsString::from(format!("musescore://extensions/v1/{filename}")),
        ]);
        let result = renderer::run_with_config(
            executable,
            &args,
            renderer::CONVERSION_TIMEOUT,
            cancelled,
            config_dir.as_deref(),
        );
        let _ = fs::remove_file(plugin_path);
        result?;
        verify_applied(&marker, multiplier)
    }
}

#[cfg(any(target_os = "linux", target_os = "macos", target_os = "windows"))]
fn verify_applied(marker: &Path, multiplier: f64) -> Result<()> {
    let applied = std::fs::read_to_string(marker).map_err(|_| {
        "MuseScore did not confirm the requested tempo; the track was not published."
    })?;
    let actual = applied
        .lines()
        .find_map(|line| line.strip_prefix("applied="))
        .and_then(|value| value.trim().parse::<f64>().ok());
    if actual != Some(multiplier) {
        return Err(
            "MuseScore did not apply the requested tempo; the track was not published.".into(),
        );
    }
    Ok(())
}

#[cfg(all(test, target_os = "linux"))]
mod tests {
    use super::*;
    use std::fs;

    #[test]
    fn missing_acknowledgement_stops_render() {
        let dir = tempfile::tempdir().unwrap();
        let marker = dir.path().join("applied.ini");
        let error = verify_applied(&marker, 0.5).unwrap_err();
        assert!(error.contains("did not confirm"));
        fs::write(&marker, "[General]\napplied=1\n").unwrap();
        assert!(verify_applied(&marker, 0.5).is_err());
        fs::write(&marker, "[General]\napplied=NaN\n").unwrap();
        assert!(verify_applied(&marker, 0.5).is_err());
        fs::write(&marker, "[General]\napplied=0.5\n").unwrap();
        assert!(verify_applied(&marker, 0.5).is_ok());
    }

    #[test]
    #[ignore = "requires MUSESCORE_EXECUTABLE and TEMPO_TEST_SCORE"]
    fn native_renderer_confirms_and_changes_tempo() {
        let executable = std::env::var_os("MUSESCORE_EXECUTABLE").unwrap();
        let score = std::env::var_os("TEMPO_TEST_SCORE").unwrap();
        let dir = tempfile::tempdir().unwrap();
        let mut lengths = Vec::new();
        for percent in [100, 50, 200] {
            let track = dir.path().join(percent.to_string());
            fs::create_dir(&track).unwrap();
            let output = track.join("audio.mp3");
            let args = [
                OsString::from("-b"),
                OsString::from("192"),
                OsString::from("-o"),
                output.as_os_str().into(),
                score.clone(),
            ];
            RenderTempo { percent }
                .render(
                    Path::new(&executable),
                    &args,
                    &track,
                    &AtomicBool::new(false),
                )
                .unwrap();
            lengths.push(fs::metadata(output).unwrap().len());
        }
        assert!(lengths[1] > lengths[0]);
        assert!(lengths[2] < lengths[0]);
    }
}
