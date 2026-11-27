// A test preload of the sidecar (PL02): `node --import ./trust-test-ca.ts src/main.ts` adds the test certificate of
// `api.example.org` (fixtures/plugins-tls) to Node's default certificates, so the sidecar's TLS to the fictional
// host of the example plugin works against a local server. Only the Rust tests of plugins start the sidecar this
// way; the product never trusts anything but the system's certificates.
import { readFileSync } from "node:fs";
import { getCACertificates, setDefaultCACertificates } from "node:tls";

const cert = readFileSync(
  new URL("fixtures/plugins-tls/api.example.org.cert.pem", import.meta.url),
  "utf8",
);
setDefaultCACertificates([...getCACertificates("default"), cert]);
