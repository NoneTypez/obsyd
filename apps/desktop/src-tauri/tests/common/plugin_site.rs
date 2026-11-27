//! `api.example.org` on the loopback for the PL02 example test: a Node https server with the test certificate of
//! that name (packages/sidecar/test/fixtures/plugins-tls) that answers every request with `body` and prints the path
//! it was asked and the `Authorization` it got. `site_as("services", …)` answers for `discord.com` and
//! `api.github.com` instead (PL07). The sidecar trusts the certificates only when started with `trust-test-ca.ts`.

use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;

use super::node::{node_path, repository};

const SERVER: &str = r#"
const { readFileSync } = require("node:fs");
const { createServer } = require("node:https");
const [cert, key, body] = process.argv.slice(1);
const server = createServer({ cert: readFileSync(cert), key: readFileSync(key) }, (request, response) => {
  console.log(`path ${request.url}`);
  console.log(`auth ${request.headers.authorization ?? "-"}`);
  response.writeHead(200, { "content-type": "application/json" });
  response.end(body);
});
server.listen(0, "127.0.0.1", () => console.log(`port ${server.address().port}`));
process.stdin.on("end", () => process.exit(0));
process.stdin.resume();
"#;

pub struct Site {
    pub port: u16,
    pub paths: Arc<Mutex<Vec<String>>>,
    /// The `Authorization` of each request, `-` for none.
    pub auths: Arc<Mutex<Vec<String>>>,
    child: Child,
}

impl Drop for Site {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

pub fn site(body: &str) -> Site {
    site_as("api.example.org", body)
}

/// A site with the test certificate `<name>.cert.pem`.
pub fn site_as(name: &str, body: &str) -> Site {
    let tls = repository().join("packages/sidecar/test/fixtures/plugins-tls");
    let mut child = Command::new(node_path())
        .args(["-e", SERVER])
        .arg(tls.join(format!("{name}.cert.pem")))
        .arg(tls.join(format!("{name}.key.pem")))
        .arg(body)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()
        .expect("node starts the site");
    let mut lines = BufReader::new(child.stdout.take().expect("stdout")).lines();
    let first = lines.next().expect("a line").expect("text");
    let port = first
        .strip_prefix("port ")
        .expect("the port")
        .parse()
        .expect("a number");
    let paths = Arc::new(Mutex::new(Vec::new()));
    let auths = Arc::new(Mutex::new(Vec::new()));
    let (seen, told) = (Arc::clone(&paths), Arc::clone(&auths));
    thread::spawn(move || {
        for line in lines.map_while(Result::ok) {
            if let Some(path) = line.strip_prefix("path ") {
                seen.lock().expect("not poisoned").push(path.to_owned());
            } else if let Some(auth) = line.strip_prefix("auth ") {
                told.lock().expect("not poisoned").push(auth.to_owned());
            }
        }
    });
    Site {
        port,
        paths,
        auths,
        child,
    }
}
