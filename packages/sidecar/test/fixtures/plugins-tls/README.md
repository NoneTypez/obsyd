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

`services.cert.pem` and `services.key.pem` (PL07) are a self-signed P-256 certificate for `discord.com` and
`api.github.com`, the two hosts the core gives an account's token to. A local site of the Rust test
`plugin_ctx_flow.rs` answers for `discord.com` with it, so the test sees the token arrive where it should; only the
sidecar started with `trust-test-ca.ts` trusts it. It does not belong to those services and protects nothing.

```
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -keyout services.key.pem -out services.cert.pem -days 36500 -subj "/CN=discord.com" \
  -addext "subjectAltName=DNS:discord.com,DNS:api.github.com"
```

`browser.cert.pem` and `browser.key.pem` (PL03) are a self-signed P-256 certificate for `x.com` and
`forms.example.org`. A local site of the browser tests answers for both names: `x.com` is a host the core lets a
Twitter account's password be typed on, `forms.example.org` a host of the test plugin's manifest where no password may
go. The browser of those tests trusts this one certificate by its public key (`--ignore-certificate-errors-spki-list`,
given only by the tests); it does not belong to those sites and protects nothing.

```
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -keyout browser.key.pem -out browser.cert.pem -days 36500 -subj "/CN=x.com" \
  -addext "subjectAltName=DNS:x.com,DNS:forms.example.org"
```
