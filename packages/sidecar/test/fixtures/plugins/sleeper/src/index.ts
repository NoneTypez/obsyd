// The sleeper plugin of PL02: it ignores `ctx.signal` and keeps a timer, so only a kill ends it.
export default async function run(): Promise<void> {
  await new Promise<void>(() => {
    setInterval(() => {}, 1_000);
  });
}
