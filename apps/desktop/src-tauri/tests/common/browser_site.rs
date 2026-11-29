//! `x.com` on the loopback for the PL03 browser test: a Node https server with the test certificate of that name
//! (packages/sidecar/test/fixtures/plugins-tls/browser.*) that serves a sign-in form and prints each form it gets sent.
//! The page it answers a sent form with repeats only the name. Only a browser told to trust that certificate (the
//! sidecar started with `trust-test-ca.ts`) reaches it; it is not the real site.

use std::io::{BufRead, BufReader};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread;

use super::node::{node_path, repository};

const SERVER: &str = r#"
const { readFileSync } = require("node:fs");
const { createServer } = require("node:https");
const [cert, key] = process.argv.slice(1);
const FORM = `<!doctype html><form method="post" action="/submit"><input id="name" name="name">
<input id="login" name="login"><input id="password" name="password" type="password">
<button id="send" type="submit">Send</button></form>`;
const server = createServer({ cert: readFileSync(cert), key: readFileSync(key) }, (request, response) => {
  if (request.headers.host !== "x.com") return response.writeHead(404).end();
  let body = "";
  request.on("data", (chunk) => { body += chunk; });
  request.on("end", () => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    if (request.url !== "/submit") return response.end(FORM);
    console.log(`form ${body}`);
    const name = new URLSearchParams(body).get("name") ?? "";
    response.end(`<!doctype html><p id="result">thanks ${name}</p>`);
  });
});
server.listen(0, "127.0.0.1", () => console.log(`port ${server.address().port}`));
process.stdin.on("end", () => process.exit(0));
process.stdin.resume();
"#;

pub struct FormSite {
    pub port: u16,
    /// Each sent form, as its url-encoded body.
    pub forms: Arc<Mutex<Vec<String>>>,
    child: Child,
}

impl Drop for FormSite {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

pub fn form_site() -> FormSite {
    let tls = repository().join("packages/sidecar/test/fixtures/plugins-tls");
    let mut child = Command::new(node_path())
        .args(["-e", SERVER])
        .arg(tls.join("browser.cert.pem"))
        .arg(tls.join("browser.key.pem"))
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
    let forms = Arc::new(Mutex::new(Vec::new()));
    let told = Arc::clone(&forms);
    thread::spawn(move || {
        for line in lines.map_while(Result::ok) {
            if let Some(form) = line.strip_prefix("form ") {
                told.lock().expect("not poisoned").push(form.to_owned());
            }
        }
    });
    FormSite { port, forms, child }
}
