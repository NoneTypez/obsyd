import { checkSecrets } from "./secrets.ts";

const findings = checkSecrets(process.cwd());
for (const f of findings) {
  console.error(`${f.file}:${f.line}  ${f.rule}  ${f.text}`);
}
if (findings.length > 0) {
  console.error(
    `check:secrets: ${findings.length} finding(s). Secrets belong to the Rust core only.`,
  );
  process.exit(1);
}
console.log("check:secrets: ok");
