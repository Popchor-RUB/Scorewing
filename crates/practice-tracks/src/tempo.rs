//! Tempo scaling in the private score copy used for audio export.
use crate::Result;
use scorewing_core::xml::{child_text, set_child, visit_mut};
use scorewing_core::{Element, XMLNode};

pub(crate) fn scale(root: &mut Element, percent: u16) -> Result<()> {
    if percent == 100 {
        return Ok(());
    }
    let multiplier = f64::from(percent) / 100.0;
    let mut failure = None;
    visit_mut(root, &mut |node| {
        if node.name == "Score" {
            // MuseScore uses 120 BPM before the first written tempo. Make it
            // explicit, including in excerpts, without changing the source score.
            if let Some(measure) = node
                .get_mut_child("Staff")
                .and_then(|staff| staff.get_mut_child("Measure"))
            {
                if measure.get_child("voice").is_none() {
                    measure
                        .children
                        .push(XMLNode::Element(Element::new("voice")));
                }
                let mut tempo = Element::new("Tempo");
                set_child(&mut tempo, "tempo", "2");
                set_child(&mut tempo, "followText", "0");
                set_child(&mut tempo, "visible", "0");
                set_child(&mut tempo, "text", "120");
                measure
                    .get_mut_child("voice")
                    .unwrap()
                    .children
                    .insert(0, XMLNode::Element(tempo));
            }
        } else if node.name == "Tempo" {
            let scaled = child_text(node, "tempo")
                .and_then(|value| value.trim().parse::<f64>().ok())
                .map(|value| value * multiplier)
                .filter(|value| value.is_finite() && *value > 0.0);
            match scaled {
                Some(value) => {
                    set_child(node, "tempo", value.to_string());
                    // Keep the original label, but prevent it from resetting
                    // the numeric rate when MuseScore loads the render copy.
                    set_child(node, "followText", "0");
                }
                None => failure = Some("Cannot scale a missing or invalid MuseScore tempo.".into()),
            }
        }
    });
    failure.map_or(Ok(()), Err)
}

#[cfg(test)]
mod tests {
    use super::*;
    use scorewing_core::parse_xml;

    #[test]
    fn scales_without_follow_text_and_preserves_relative_tempo_controls() {
        let mut root = parse_xml(
            br#"<voice><Tempo><tempo>2.5</tempo><text>Allegro</text></Tempo><GradualTempoChange><tempoChangeFactor>0.5</tempoChangeFactor></GradualTempoChange></voice>"#,
            "tempo",
        ).unwrap();
        let gradual = root.get_child("GradualTempoChange").unwrap().clone();
        scale(&mut root, 75).unwrap();
        let tempo = root.get_child("Tempo").unwrap();
        assert_eq!(child_text(tempo, "tempo").as_deref(), Some("1.875"));
        assert_eq!(child_text(tempo, "followText").as_deref(), Some("0"));
        assert_eq!(child_text(tempo, "text").as_deref(), Some("Allegro"));
        assert_eq!(root.get_child("GradualTempoChange"), Some(&gradual));
    }

    #[test]
    fn rejects_invalid_rates_instead_of_rendering_at_the_wrong_speed() {
        for value in ["", "bad", "NaN", "inf", "0", "-2", "1e308"] {
            let mut root = parse_xml(
                format!("<Tempo><tempo>{value}</tempo></Tempo>").as_bytes(),
                "invalid tempo",
            )
            .unwrap();
            assert!(scale(&mut root, 300).unwrap_err().contains("invalid"));
        }
        let mut root = Element::new("Tempo");
        assert!(scale(&mut root, 75).is_err());
    }
}
