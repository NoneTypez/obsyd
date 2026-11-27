//! The services whose accounts keep a token (P04: Discord and GitHub, `ServiceApiKey`) and the only hosts their token
//! goes to (PL07). The table is the core's: a plugin's manifest names the hosts it may reach, this table names the
//! hosts a token may reach. A host matches exactly (the URL parser gives it in lower case); a subdomain, a longer name
//! or another service's host gets nothing.

use zeroize::Zeroizing;

pub struct ServiceAuth {
    /// The stored kind of the account.
    pub service: &'static str,
    pub hosts: &'static [&'static str],
    /// What stands before the token in `Authorization`; none for Discord's user token.
    pub scheme: Option<&'static str>,
}

pub const SERVICE_AUTH: [ServiceAuth; 2] = [
    ServiceAuth {
        service: "discord",
        hosts: &["discord.com"],
        scheme: None,
    },
    ServiceAuth {
        service: "github",
        hosts: &["api.github.com"],
        scheme: Some("Bearer"),
    },
];

/// The entry of `service` when `host` is one of its own.
pub fn auth_of(service: &str, host: &str) -> Option<&'static ServiceAuth> {
    SERVICE_AUTH
        .iter()
        .find(|auth| auth.service == service && auth.hosts.contains(&host))
}

impl ServiceAuth {
    /// The value of the `Authorization` header with `token`.
    pub fn header(&self, token: &str) -> Zeroizing<String> {
        Zeroizing::new(match self.scheme {
            Some(scheme) => format!("{scheme} {token}"),
            None => token.to_owned(),
        })
    }
}
