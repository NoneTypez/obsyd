//! A profile behind a SOCKS5 proxy for the plugin benches (PL02, RN03): the bench's wallet in it, the proxy's
//! password in the vault.

use obsyd_core::db::{NewProfile, NewProxy, Profiles, Proxies, Wallets};
use obsyd_core::vault::SecretBytes;

use super::plugin::PluginBench;

pub const PROXY_LOGIN: &str = "user14";
pub const PROXY_PASSWORD: &str = "harbor-lamp-42";

impl PluginBench {
    /// Puts the bench's wallet into the profile «Farm 001» behind a SOCKS5 proxy with a login and a password.
    pub fn profile_behind(&self, proxy_port: u16) -> String {
        let password = SecretBytes::new(PROXY_PASSWORD.as_bytes().to_vec());
        let secret = self
            .bench
            .vault
            .call(|v| v.put_proxy_password(password))
            .0
            .expect("stores the password");
        let database = self.database();
        let proxy = Proxies::new(database.clone())
            .add(NewProxy {
                scheme: "socks5".to_owned(),
                host: "127.0.0.1".to_owned(),
                port: proxy_port,
                login: Some(PROXY_LOGIN.to_owned()),
                secret_id: Some(secret),
            })
            .expect("a proxy");
        let profile = Profiles::new(database.clone())
            .create(NewProfile {
                label: "Farm 001".to_owned(),
                group_id: None,
                proxy_id: Some(proxy),
                notes: String::new(),
            })
            .expect("a profile");
        Wallets::new(database)
            .assign(&self.bench.wallet, Some(&profile))
            .expect("assigns");
        profile
    }
}
