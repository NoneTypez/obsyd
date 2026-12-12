use super::{DownloadCount, NOTES_LIMIT, UpdateError, admit_install, clean_notes, error_of};

#[test]
fn an_installation_needs_a_found_version_no_run_and_no_refresh() {
    assert_eq!(admit_install(false, 0, true), Err(UpdateError::NoUpdate));
    assert_eq!(admit_install(true, 1, true), Err(UpdateError::RunsActive));
    assert_eq!(admit_install(true, 0, false), Err(UpdateError::Busy));
    // A run is named before a refresh: it is the reason the person can act on.
    assert_eq!(admit_install(true, 2, false), Err(UpdateError::RunsActive));
    assert_eq!(admit_install(true, 0, true), Ok(()));
}

#[test]
fn a_bad_or_rebound_signature_is_refused_as_such() {
    use tauri_plugin_updater::Error as E;
    assert_eq!(
        error_of(&E::MissingSignedVersion),
        UpdateError::BadSignature
    );
    assert_eq!(
        error_of(&E::SignatureUtf8("x".into())),
        UpdateError::BadSignature
    );
    assert_eq!(error_of(&E::Network("down".into())), UpdateError::Offline);
    assert_eq!(error_of(&E::ReleaseNotFound), UpdateError::Offline);
    assert_eq!(error_of(&E::UnsupportedArch), UpdateError::Failed);
}

#[test]
fn notes_are_plain_text_cut_at_the_limit() {
    assert_eq!(clean_notes(None), None);
    assert_eq!(clean_notes(Some("  \n ")), None);
    assert_eq!(
        clean_notes(Some("Fixes\u{1b}[31m\n- one\tline\u{7}")),
        Some("Fixes[31m\n- one\tline".to_owned())
    );
    let long = "a".repeat(NOTES_LIMIT + 50);
    assert_eq!(
        clean_notes(Some(&long)).map(|n| n.chars().count()),
        Some(NOTES_LIMIT)
    );
}

#[test]
fn a_download_tells_each_whole_percent_once() {
    let mut count = DownloadCount::default();
    assert_eq!(count.add(10, None), None);
    let mut count = DownloadCount::default();
    assert_eq!(count.add(1, Some(1000)), Some(0));
    assert_eq!(count.add(1, Some(1000)), None);
    assert_eq!(count.add(498, Some(1000)), Some(50));
    assert_eq!(count.add(600, Some(1000)), Some(100));
    assert_eq!(count.add(1, Some(1000)), None);
}
