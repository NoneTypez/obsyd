//! The API keys of RPC services (S02, ADR 0097): a key is a class 3 secret the core keeps; it is put into the address
//! the sidecar asks — where the service takes it — and nowhere else. The window sees the address without the key and
//! the name of the service.

/// Where a service takes its key.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeyPlace {
    /// The last part of the path: `https://eth-mainnet.g.alchemy.com/v2/<key>`.
    Path,
    /// A query parameter: `?api-key=<key>`.
    Query(&'static str),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Service {
    pub name: &'static str,
    suffix: &'static str,
    place: KeyPlace,
}

const SERVICES: [Service; 7] = [
    Service {
        name: "Alchemy",
        suffix: "alchemy.com",
        place: KeyPlace::Path,
    },
    Service {
        name: "Infura",
        suffix: "infura.io",
        place: KeyPlace::Path,
    },
    Service {
        name: "Ankr",
        suffix: "ankr.com",
        place: KeyPlace::Path,
    },
    Service {
        name: "QuickNode",
        suffix: "quiknode.pro",
        place: KeyPlace::Path,
    },
    Service {
        name: "Helius",
        suffix: "helius-rpc.com",
        place: KeyPlace::Query("api-key"),
    },
    Service {
        name: "toncenter",
        suffix: "toncenter.com",
        place: KeyPlace::Query("api_key"),
    },
    Service {
        name: "dRPC",
        suffix: "drpc.org",
        place: KeyPlace::Query("dkey"),
    },
];

/// The place of the key in an address of an unknown service.
pub const PLACEHOLDER: &str = "{key}";
const MAX_URL: usize = 512;
const MAX_KEY: usize = 256;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum KeyRefusal {
    /// Neither a known service nor `{key}` in the address.
    NoPlace,
    /// Empty, too long, or a character that would change the address.
    Invalid,
}

/// The host of an address, without user, port or path.
pub fn host_of(url: &str) -> Option<&str> {
    let rest = url.split_once("://")?.1;
    let authority = rest.split(['/', '?', '#']).next()?;
    let host = authority.rsplit('@').next()?;
    let host = host.split(':').next()?;
    (!host.is_empty()).then_some(host)
}

/// The host with its port as the sidecar's gate counts it (`URL.host`): no user, no default port.
pub fn authority_of(url: &str) -> Option<String> {
    let (scheme, rest) = url.split_once("://")?;
    let authority = rest.split(['/', '?', '#']).next()?;
    let authority = authority.rsplit('@').next()?.to_ascii_lowercase();
    let default = if scheme.eq_ignore_ascii_case("https") {
        ":443"
    } else {
        ":80"
    };
    let authority = authority
        .strip_suffix(default)
        .unwrap_or(&authority)
        .to_owned();
    (!authority.is_empty()).then_some(authority)
}

/// The service of an address by its host.
pub fn service_of(url: &str) -> Option<Service> {
    let host = host_of(url)?.to_ascii_lowercase();
    SERVICES
        .into_iter()
        .find(|s| host == s.suffix || host.ends_with(&format!(".{}", s.suffix)))
}

pub fn placeholder_in(url: &str) -> bool {
    url.contains(PLACEHOLDER)
}

/// An address the core may store: `http(s)://` with a host, no space, no `{key}` (that needs a key), 512 at most.
pub fn valid_url(url: &str) -> bool {
    let scheme = url.starts_with("https://") || url.starts_with("http://");
    scheme
        && url.len() <= MAX_URL
        && !url.chars().any(char::is_whitespace)
        && host_of(url).is_some()
        && !placeholder_in(url)
}

fn safe_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= MAX_KEY
        && key
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~'))
}

/// The address with the key in it: in `{key}`, else where the service takes it.
pub fn with_key(url: &str, key: &str) -> Result<String, KeyRefusal> {
    if !safe_key(key) {
        return Err(KeyRefusal::Invalid);
    }
    if placeholder_in(url) {
        return Ok(url.replacen(PLACEHOLDER, key, 1));
    }
    let service = service_of(url).ok_or(KeyRefusal::NoPlace)?;
    let (base, query) = match url.split_once('?') {
        Some((base, query)) => (base, Some(query)),
        None => (url, None),
    };
    Ok(match service.place {
        KeyPlace::Path => {
            let path = format!("{}/{key}", base.trim_end_matches('/'));
            query.map_or(path.clone(), |q| format!("{path}?{q}"))
        }
        KeyPlace::Query(name) => match query {
            Some(q) => format!("{base}?{q}&{name}={key}"),
            None => format!("{base}?{name}={key}"),
        },
    })
}
