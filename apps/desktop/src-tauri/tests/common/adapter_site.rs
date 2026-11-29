//! A fictional exchange for the adapter tests (E09): `api.example.org` on the loopback with the test certificate,
//! which checks every request the way an exchange would — `X-SIGN` is the HMAC-SHA256 with the account's secret of
//! `X-TS + GET + path + query`, `X-TS` within 30 s — and answers the key's rights or the balances in its own names
//! (E09b), or 401. It prints the path and its verdict for each request. The HMAC is Node's own, so the core's signature is checked independently.

use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;

use super::node::{node_path, repository};

const SERVER: &str = r#"
const { readFileSync } = require("node:fs");
const { createHmac } = require("node:crypto");
const { createServer } = require("node:https");
const [cert, key, apiKey, secret] = process.argv.slice(1);
const HELD = JSON.stringify({ balances: [
  { coin: "usdt", available: "1250.75", frozen: "0" },
  { coin: "ETH", available: "0.000000000000000001", frozen: "2.5" },
] });
const server = createServer({ cert: readFileSync(cert), key: readFileSync(key) }, (request, response) => {
  const url = new URL(request.url, "https://api.example.org");
  const ts = request.headers["x-ts"] ?? "";
  const query = url.search.startsWith("?") ? url.search.slice(1) : "";
  const want = createHmac("sha256", secret).update(`${ts}GET${url.pathname}${query}`).digest("hex");
  const fresh = Math.abs(Date.now() - Number(ts)) < 30000;
  const ok = request.headers["x-key"] === apiKey && request.headers["x-sign"] === want && fresh;
  console.log(`path ${request.url}`);
  console.log(`verdict ${ok ? "ok" : "refused"}`);
  response.writeHead(ok ? 200 : 401, { "content-type": "application/json" });
  const answer = url.pathname === "/api/v1/balances" ? HELD : '{"read":true,"spot":true,"withdraw":false}';
  response.end(ok ? answer : '{"error":"bad signature"}');
});
server.listen(0, "127.0.0.1", () => console.log(`port ${server.address().port}`));
process.stdin.on("end", () => process.exit(0));
process.stdin.resume();
"#;

pub struct ExchangeSite {
    pub port: u16,
    /// `path …` and `verdict …` lines, in order.
    pub seen: Arc<Mutex<Vec<String>>>,
    child: Child,
}

impl ExchangeSite {
    /// The exchange falls silent: nothing listens on its port any more.
    pub fn stop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

impl Drop for ExchangeSite {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// The site that takes exactly `api_key` and `secret`.
pub fn exchange_site(api_key: &str, secret: &str) -> ExchangeSite {
    let tls = repository().join("packages/sidecar/test/fixtures/plugins-tls");
    let mut child = Command::new(node_path())
        .args(["-e", SERVER])
        .arg(tls.join("api.example.org.cert.pem"))
        .arg(tls.join("api.example.org.key.pem"))
        .args([api_key, secret])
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
    let seen = Arc::new(Mutex::new(Vec::new()));
    let told = Arc::clone(&seen);
    thread::spawn(move || {
        for line in lines.map_while(Result::ok) {
            told.lock().expect("not poisoned").push(line);
        }
    });
    ExchangeSite { port, seen, child }
}
