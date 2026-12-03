import { describe, expect, it } from "vitest";
import { demoSourceDetails } from "../../../core/stub/settings-sources-demo";
import { groupCount, rowView } from "./sources-view";

describe("a row of the data sources tab (ST-03)", () => {
  const online = demoSourceDetails(false);
  const offline = demoSourceDetails(true);

  it("shows a live source with its reply, last answer and use of the minute", () => {
    const eth = online.networks[0];
    if (!eth) throw new Error("no row");
    expect(rowView(eth, false)).toEqual({
      state: "ok",
      label: "st.status.ok",
      reason: null,
      replyMs: 96,
      lastOk: "2026-11-13T21:42:00",
      limit: { used: 41, limit: 300, percent: 14 },
    });
  });

  it("shows a silent source with its reason and its full minute", () => {
    const sui = online.networks[5];
    if (!sui) throw new Error("no row");
    expect(rowView(sui, false)).toMatchObject({
      state: "fail",
      label: "st.status.fail",
      reason: "st.src.reason.rate",
      replyMs: null,
      limit: { used: 30, limit: 30, percent: 100 },
    });
    const okx = online.exchanges[5];
    if (!okx) throw new Error("no row");
    expect(rowView(okx, false).reason).toBe("st.src.reason.sign");
  });

  it("shows a source never asked as not checked, without times", () => {
    const bingx = online.exchanges[6];
    if (!bingx) throw new Error("no row");
    expect(rowView(bingx, false)).toEqual({
      state: "unchecked",
      label: "st.status.unchecked",
      reason: null,
      replyMs: null,
      lastOk: null,
      limit: null,
    });
  });

  it("shows every source without a network as «No network» at its last answer", () => {
    const eth = offline.networks[0];
    if (!eth) throw new Error("no row");
    expect(rowView(eth, true)).toEqual({
      state: "unchecked",
      label: "st.status.nonet",
      reason: null,
      replyMs: null,
      lastOk: "2026-11-13T20:58:00",
      limit: null,
    });
  });

  it("counts the answering sources of a group among the connected ones", () => {
    expect(groupCount(online.networks, false)).toEqual({ up: 5, total: 6 });
    expect(groupCount(online.exchanges, false)).toEqual({ up: 5, total: 6 });
    expect(groupCount(offline.networks, true)).toEqual({ up: 0, total: 6 });
  });
});
