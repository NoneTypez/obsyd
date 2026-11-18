import { buildStub } from "./screenshot/run.ts";

// The stub app is built once, before any test file of the tools project starts. Every e2e and screenshot test
// serves the same `dist-stub`; when each file rebuilt it in its own beforeAll, files ran in parallel and one
// build emptied the folder while another file was serving it (404s, `__ready` timeouts, ENOTEMPTY in CI).
export default function setup(): void {
  buildStub();
}
