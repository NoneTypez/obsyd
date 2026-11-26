# Test certificate of the proxy check (P05)

`localhost.cert.pem` and `localhost.key.pem` are a self-signed P-256 certificate for `localhost` and `127.0.0.1`,
made once for the tests of `src/proxy` (an `https` proxy and an `https` target on the loopback). They protect
nothing and are trusted only by those tests, which pass the certificate as `ca`.

```
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes \
  -keyout localhost.key.pem -out localhost.cert.pem -days 36500 -subj "/CN=localhost" \
  -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
```
