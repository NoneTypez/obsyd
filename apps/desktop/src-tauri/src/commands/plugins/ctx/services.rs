//! The services whose accounts keep a token (P04: Discord and GitHub, `ServiceApiKey`) and the only hosts their token
//! goes to (PL07). The table is the core's: a plugin's manifest names the hosts it may reach, this table names the
//! hosts a token may reach. A host matches exactly (the URL parser gives it in lower case); a subdomain, a longer name
//! or another service's host gets nothing. Every other service keeps a password (P04, `AccountPassword`), and PL03's
//! table names the only hosts the host may type it into a page of; a service with no host of its own (e-mail, phone,
//! other) has no password typed at all (Q107).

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

/// The hosts whose pages a service's password may be typed into (PL03): its sign-in pages, nothing else.
pub struct ServiceLogin {
    pub service: &'static str,
    pub hosts: &'static [&'static str],
}

pub const PASSWORD_HOSTS: [ServiceLogin; 2] = [
    ServiceLogin {
        service: "twitter",
        hosts: &["x.com", "twitter.com"],
    },
    ServiceLogin {
        service: "telegram",
        hosts: &["web.telegram.org"],
    },
];

/// Whether a password of `service` may be typed into a page of `host`.
pub fn password_host(service: &str, host: &str) -> bool {
    PASSWORD_HOSTS
        .iter()
        .any(|login| login.service == service && login.hosts.contains(&host))
}
