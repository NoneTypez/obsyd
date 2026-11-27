// A test loader for plugins (PL06 criterion 2): started in the place of `boot.ts` with the same sandbox flags,
// it imports the plugin's entry and calls it with a `ctx` that answers from a scenario (the last argument, JSON)
// and prints every call as one JSON line. The runner of PL02 gives the real `ctx`; until then this proves that
// a plugin written by the rules loads and runs in the sandbox. It reads no file but itself and the plugin.
import { pathToFileURL } from "node:url";
import type { HttpReply, PluginContext, RefusalCode, Target } from "@obsyd/plugin-sdk";

export interface Scenario {
  readonly target: Target;
  /** The replies of `ctx.http.fetch`, in order; none left → the call fails with `network`. */
  readonly http: HttpReply[];
  /** `ctx.sign.evm` fails with this code. */
  readonly refuseSign?: RefusalCode;
}

function print(call: Record<string, unknown>): void {
  process.stdout.write(`${JSON.stringify(call)}\n`);
}

function refusal(code: RefusalCode): Error & { code: RefusalCode } {
  return Object.assign(new Error(`refused: ${code}`), { code });
}

/** A part of `ctx` the scenario does not serve: every call is refused as not requested. */
function notServed<T extends object>(): T {
  return new Proxy({} as T, {
    get: () => () => Promise.reject(refusal("notRequested")),
  });
}

function contextOf(scenario: Scenario): PluginContext {
  const replies = [...scenario.http];
  return {
    target: scenario.target,
    mode: "live",
    signal: new AbortController().signal,
    http: {
      fetch: async (request) => {
        print({ call: "http.fetch", request });
        const reply = replies.shift();
        if (reply === undefined) throw refusal("network");
        return reply;
      },
    },
    sign: {
      evm: async (transaction) => {
        print({ call: "sign.evm", transaction });
        if (scenario.refuseSign !== undefined) throw refusal(scenario.refuseSign);
        return { hash: `0x${"ab".repeat(32)}`, simulated: false };
      },
      evmMessage: () => Promise.reject(refusal("notRequested")),
    },
    log: { step: async (step, result) => print({ call: "log.step", step, result }) },
    account: { list: async () => [] },
    chain: notServed(),
    browser: notServed(),
    exchange: notServed(),
  };
}

const [entry, scenarioText] = process.argv.slice(2);
if (entry !== undefined && scenarioText !== undefined) {
  const plugin = (await import(pathToFileURL(entry).href)) as {
    default: (ctx: PluginContext) => Promise<void>;
  };
  await plugin.default(contextOf(JSON.parse(scenarioText) as Scenario));
}
