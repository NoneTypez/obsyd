// A test preload of the sidecar (PL02): `node --import ./trust-test-ca.ts src/main.ts` adds the test certificates of
// `api.example.org` and of the token services `discord.com`/`api.github.com` (PL07; fixtures/plugins-tls) to Node's
// default certificates, so the sidecar's TLS to those hosts works against a local server. Only the Rust tests of plugins start the sidecar this
// way; the product never trusts anything but the system's certificates.
import { readFileSync } from "node:fs";
import { getCACertificates, setDefaultCACertificates } from "node:tls";

const certs = ["api.example.org.cert.pem", "services.cert.pem"].map((name) =>
  readFileSync(new URL(`fixtures/plugins-tls/${name}`, import.meta.url), "utf8"),
);
setDefaultCACertificates([...getCACertificates("default"), ...certs]);
