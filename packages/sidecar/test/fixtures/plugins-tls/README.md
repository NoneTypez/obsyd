# Test certificate of the plugin host (PL02)

`api.example.org.cert.pem` and `api.example.org.key.pem` are a self-signed P-256 certificate for `api.example.org`, the
fictional host of the control example plugin (`../plugins/example`). They protect nothing: a local https server of the
tests answers for that name, and only those tests trust the certificate — the Vitest tests pass it as `ca`, the Rust
tests start the sidecar with `--import ../../trust-test-ca.ts`, which adds it to Node's default certificates.

```
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -keyout api.example.org.key.pem -out api.example.org.cert.pem -days 36500 -subj "/CN=api.example.org" \
  -addext "subjectAltName=DNS:api.example.org"
```
