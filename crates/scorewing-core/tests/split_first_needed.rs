mod common;

use common::*;
use scorewing_core::{split::split_lane_first_needed, split_plan, Part};

fn location(part: &Part, mode: &str, voice: &str, tone: usize) -> (String, String) {
    let lane = split_plan(part, mode)
        .unwrap()
        .into_iter()
        .find(|lane| lane.voice == voice && lane.tone == tone)
        .unwrap();
    split_lane_first_needed(part, &lane).unwrap()
}

#[test]
fn lanes_use_earliest_onset_and_each_chord_width() {
    let score = score_div(
        &[(
            "S",
            vec![
                forward(6)
                    + &n("C").duration(2).xml()
                    + &backup(8)
                    + &n("D").duration(2).xml()
                    + &n("F").duration(2).chord().xml()
                    + &n("E").duration(2).xml()
                    + &n("G").duration(2).chord().xml()
                    + &n("B").duration(2).chord().xml(),
            ],
        )],
        4,
    );
    let part = &score.parts[0];
    assert_eq!(location(part, "chords", "1", 0), ("1".into(), "1".into()));
    assert_eq!(location(part, "chords", "1", 1), ("1".into(), "1".into()));
    assert_eq!(location(part, "chords", "1", 2), ("1".into(), "1½".into()));
}

#[test]
fn voice_rests_grace_and_measure_order_are_preserved() {
    let mut score = score(&[(
        "S",
        vec![
            n("C").voice("1").rest().xml(),
            n("D").voice("2").grace().xml() + &n("E").voice("2").xml(),
        ],
    )]);
    score.parts[0].measures[0]
        .source
        .attributes
        .insert("number".into(), "pickup".into());
    score.parts[0].measures[1]
        .source
        .attributes
        .remove("number");
    let part = &score.parts[0];
    assert_eq!(
        location(part, "voices", "1", 0),
        ("pickup".into(), "1".into())
    );
    assert_eq!(location(part, "voices", "2", 0), ("2".into(), "1".into()));
}

#[test]
fn written_meter_is_inherited_and_mixed_units_fall_back_to_quarters() {
    let mut score = score_div(&[("S", vec![
        "<attributes><time><beats>6</beats><beat-type>8</beat-type></time></attributes>".to_owned()
            + &n("C").duration(3).xml(),
        forward(5) + &n("D").voice("2").duration(1).xml(),
        "<attributes><time><beats>3</beats><beat-type>8</beat-type><beats>2</beats><beat-type>4</beat-type></time></attributes>".to_owned()
            + &forward(5) + &n("E").voice("3").duration(1).xml(),
        "<attributes><time><beats>4</beats><beat-type>4</beat-type></time></attributes>".to_owned()
            + &forward(1) + &n("F").voice("4").duration(1).xml(),
        "<attributes><divisions>7</divisions></attributes>".to_owned()
            + &forward(1) + &n("G").voice("5").duration(1).xml(),
    ])], 6);
    score.parts[0].measures[1]
        .source
        .attributes
        .insert("number".into(), "A".into());
    let part = &score.parts[0];
    assert_eq!(location(part, "voices", "2", 0), ("A".into(), "2⅔".into()));
    assert_eq!(location(part, "voices", "3", 0), ("3".into(), "1⅚".into()));
    assert_eq!(location(part, "voices", "4", 0), ("4".into(), "1⅙".into()));
    assert_eq!(
        location(part, "voices", "5", 0),
        ("5".into(), "1 1/7".into())
    );
}
