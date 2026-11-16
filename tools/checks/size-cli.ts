import { checkSize } from "./size.ts";

const violations = checkSize(process.cwd());
for (const v of violations) {
  console.error(`${v.file}: ${v.lines} lines, the limit is ${v.limit}; split the file`);
}
if (violations.length > 0) {
  console.error(`check:size: ${violations.length} file(s) over the limit`);
  process.exit(1);
}
console.log("check:size: ok");
