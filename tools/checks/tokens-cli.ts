import { checkTokens } from "./tokens-run.ts";

const violations = checkTokens(process.cwd());
for (const v of violations) {
  console.error(`${v.file}:${v.line}  ${v.kind}  ${v.text}  (use a token from tokens.css)`);
}
if (violations.length > 0) {
  console.error(`check:tokens: ${violations.length} literal(s) outside tokens.css`);
  process.exit(1);
}
console.log("check:tokens: ok");
