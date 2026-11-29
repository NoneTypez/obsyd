// A test preload of the sidecar (PL02): `node --import ./trust-test-ca.ts src/main.ts` adds the test certificates of
// `api.example.org` and of the token services `discord.com`/`api.github.com` (PL07; fixtures/plugins-tls) to Node's
// default certificates, so the sidecar's TLS to those hosts works against a local server. It also tells the plugin
// browser (PL03) to trust the test certificate of `x.com`/`forms.example.org` by its public key. Only the Rust tests of
// plugins start the sidecar this way; the product never trusts anything but the system's certificates.
import { createHash, X509Certificate } from "node:crypto";
import { readFileSync } from "node:fs";
import { getCACertificates, setDefaultCACertificates } from "node:tls";

const read = (name: string) =>
  readFileSync(new URL(`fixtures/plugins-tls/${name}`, import.meta.url), "utf8");

const certs = ["api.example.org.cert.pem", "services.cert.pem"].map(read);
setDefaultCACertificates([...getCACertificates("default"), ...certs]);

const browserKey = new X509Certificate(read("browser.cert.pem")).publicKey.export({
  type: "spki",
  format: "der",
});
(globalThis as Record<symbol, unknown>)[Symbol.for("obsyd.test.browserTrust")] = [
  createHash("sha256").update(browserKey).digest("base64"),
];
