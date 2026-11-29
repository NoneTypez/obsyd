//! The browser of a target in `plugin.run` (PL03): a profile's target gets the folder of that profile's browser under
//! the application's browser folder — the core's path, never the plugin's — and a wallet of the pool gets none.

use std::path::Path;

use serde_json::{Value, json};

use super::stand::Stand;
use crate::commands::plugins::target_of;

fn params(stand: &Stand, browsers: &Path) -> Value {
    let item = stand
        .book
        .item_in_flight(&stand.run, &stand.item)
        .expect("in flight");
    let (value, _) = stand.fixture.call(|v| Ok(target_of(v, &item, browsers)));
    value.expect("open").expect("read")
}

#[test]
fn a_profile_s_target_gets_its_browser_folder_and_a_pool_wallet_none() {
    let browsers = Path::new("/data/browser");
    let stand = Stand::new();
    let profile = stand.profile.clone().expect("a profile");
    let dir = browsers.join(&profile);
    assert_eq!(
        params(&stand, browsers)["browser"],
        json!({ "dir": dir.to_str().expect("text") })
    );
    assert_eq!(params(&Stand::pool(), browsers)["browser"], Value::Null);
}
