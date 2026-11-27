import type { StepResult } from "@obsyd/plugin-sdk";

/** The one step of the sample: eligible when the reply says so. */
export function verdict(reply: { readonly status: number; readonly body: string }): StepResult {
  return reply.status === 200 && reply.body.includes('"eligible":true') ? "ok" : "skipped";
}
