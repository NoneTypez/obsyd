//! `api.example.org` on the loopback for the PL02 example test: a Node https server with the test certificate of
//! that name (packages/sidecar/test/fixtures/plugins-tls) that answers every request with `body` and prints the path
//! it was asked. The sidecar trusts the certificate only when started with `trust-test-ca.ts`.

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
    child: Child,
}

impl Drop for Site {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

pub fn site(body: &str) -> Site {
    let tls = repository().join("packages/sidecar/test/fixtures/plugins-tls");
    let mut child = Command::new(node_path())
        .args(["-e", SERVER])
        .arg(tls.join("api.example.org.cert.pem"))
        .arg(tls.join("api.example.org.key.pem"))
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
    let seen = Arc::clone(&paths);
    thread::spawn(move || {
        for line in lines.map_while(Result::ok) {
            if let Some(path) = line.strip_prefix("path ") {
                seen.lock().expect("not poisoned").push(path.to_owned());
            }
        }
    });
    Site { port, paths, child }
}
