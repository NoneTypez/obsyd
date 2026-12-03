import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatDay,
  formatDuration,
  formatNumber,
  formatPercent,
  formatPriceRaw,
  formatSignedPercent,
  formatTime,
  formatTokenAmount,
  formatTokenShort,
  formatUsd,
  formatUsdRaw,
  localDate,
} from "./format";

// Russian formats use no-break spaces; compare with ordinary ones to keep the tests readable.
const plain = (text: string) => text.replace(/[  ]/g, " ");

describe("formatNumber", () => {
  it("uses the separators of the language", () => {
    expect(formatNumber("en", 1234567.5)).toBe("1,234,567.5");
    expect(plain(formatNumber("ru", 1234567.5))).toBe("1 234 567,5");
  });

  it("formats zero, negative and very large values", () => {
    expect(formatNumber("en", 0)).toBe("0");
    expect(formatNumber("en", -1500)).toBe("-1,500");
    expect(formatNumber("en", 123456789012345678901234567890n)).toBe(
      "123,456,789,012,345,678,901,234,567,890",
    );
  });

  it("passes Intl options through", () => {
    expect(formatNumber("en", 1.23456, { maximumFractionDigits: 2 })).toBe("1.23");
  });
});

describe("formatPercent", () => {
  it("formats a fraction as a rounded percent", () => {
    expect(formatPercent("en", 0.125)).toBe("13%");
    expect(plain(formatPercent("ru", 0.125))).toBe("13 %");
    expect(formatPercent("en", 0)).toBe("0%");
  });
});

describe("formatUsdRaw", () => {
  it("rounds an exact core value to cents only for the screen", () => {
    // 2711.81619315250000025 $: the exact value of a portfolio (D01).
    expect(formatUsdRaw("en", "271181619315250000025", 17)).toBe("$2,712");
    expect(formatUsdRaw("en", "271181619315250000025", 17, { maximumFractionDigits: 2 })).toBe(
      "$2,711.82",
    );
    expect(
      plain(formatUsdRaw("ru", "271181619315250000025", 17, { maximumFractionDigits: 2 })),
    ).toBe("2 711,82 $");
  });

  it("rounds half a cent up and keeps whole dollars of a small scale", () => {
    expect(formatUsdRaw("en", "5", 3, { maximumFractionDigits: 2 })).toBe("$0.01");
    expect(formatUsdRaw("en", "4999", 6, { maximumFractionDigits: 2 })).toBe("$0.00");
    expect(formatUsdRaw("en", "12", 0)).toBe("$12");
    expect(formatUsdRaw("en", "0", 0)).toBe("$0");
  });

  it("keeps every digit of a very large value and refuses what is not digits", () => {
    expect(formatUsdRaw("en", `${"9".repeat(30)}`, 6)).toBe("$1,000,000,000,000,000,000,000,000");
    expect(formatUsdRaw("en", `123456789012345678901${"0".repeat(18)}`, 18)).toBe(
      "$123,456,789,012,345,678,901",
    );
    expect(() => formatUsdRaw("en", "1.5", 2)).toThrow();
    expect(() => formatUsdRaw("en", "-1", 2)).toThrow();
  });
});

describe("formatUsd", () => {
  it("formats integer cents as dollars without fractions by default", () => {
    expect(formatUsd("en", 123400n)).toBe("$1,234");
    expect(plain(formatUsd("ru", 123400n))).toBe("1 234 $");
  });

  it("can show the cents", () => {
    expect(formatUsd("en", 50n, { maximumFractionDigits: 2 })).toBe("$0.50");
    expect(plain(formatUsd("ru", 50n, { maximumFractionDigits: 2 }))).toBe("0,50 $");
  });

  it("formats zero, negative and very large amounts exactly", () => {
    expect(formatUsd("en", 0n)).toBe("$0");
    expect(formatUsd("en", -250000n)).toBe("-$2,500");
    expect(formatUsd("en", 12345678901234567890100n)).toBe("$123,456,789,012,345,678,901");
  });
});

describe("formatTokenAmount", () => {
  it("keeps all 18 decimals of a token amount", () => {
    expect(formatTokenAmount("en", 1234567890123456789n, 18)).toBe("1.234567890123456789");
    expect(formatTokenAmount("ru", 1234567890123456789n, 18)).toBe("1,234567890123456789");
  });

  it("takes the raw amount as a string as well", () => {
    expect(formatTokenAmount("en", "1234567890123456789", 18)).toBe("1.234567890123456789");
  });

  it("does not lose precision on a huge balance", () => {
    expect(formatTokenAmount("en", 123456789012345678123456789012345678n, 18)).toBe(
      "123,456,789,012,345,678.123456789012345678",
    );
  });

  it("handles zero, whole amounts, a small raw value and a negative one", () => {
    expect(formatTokenAmount("en", 0n, 18)).toBe("0");
    expect(formatTokenAmount("en", 5000000000000000000n, 18)).toBe("5");
    expect(formatTokenAmount("en", 1n, 18)).toBe("0.000000000000000001");
    expect(formatTokenAmount("en", -1500000n, 6)).toBe("-1.5");
  });

  it("works for tokens with 0 and 6 decimals", () => {
    expect(formatTokenAmount("en", 42n, 0)).toBe("42");
    expect(formatTokenAmount("en", 1234567n, 6)).toBe("1.234567");
  });

  it("can limit the fraction digits", () => {
    expect(formatTokenAmount("en", 1234567890123456789n, 18, { maxFractionDigits: 4 })).toBe(
      "1.2346",
    );
  });

  it("refuses a raw amount that is not a whole number", () => {
    expect(() => formatTokenAmount("en", "1.5", 18)).toThrow(/whole number/);
  });
});

describe("dates and times", () => {
  const moment = "2026-01-15T09:05:00Z";

  it("formats a date by the language", () => {
    expect(formatDate("en", moment, { timeZone: "UTC" })).toBe("Jan 15, 2026");
    expect(plain(formatDate("ru", moment, { timeZone: "UTC" }))).toBe("15 янв. 2026 г.");
  });

  it("formats a 24-hour time", () => {
    expect(formatTime("en", moment, { timeZone: "UTC" })).toBe("09:05");
    expect(formatTime("ru", new Date(moment), { timeZone: "UTC" })).toBe("09:05");
  });

  it("follows the time zone", () => {
    expect(formatTime("en", moment, { timeZone: "Asia/Tokyo" })).toBe("18:05");
  });
});

describe("formatDuration", () => {
  const t = (key: string, vars?: Record<string, string | number>) =>
    `${key}:${JSON.stringify(vars)}`;

  it("uses the minutes form below an hour and hours with minutes above", () => {
    expect(formatDuration(t, 45)).toBe('common.duration.m:{"m":45}');
    expect(formatDuration(t, 84)).toBe('common.duration.hm:{"h":1,"m":24}');
    expect(formatDuration(t, 0)).toBe('common.duration.m:{"m":0}');
  });
});

describe("localDate", () => {
  it("gives the local calendar date as YYYY-MM-DD, zero-padded", () => {
    expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    expect(localDate(new Date(2026, 10, 13, 0, 1))).toBe("2026-11-13");
  });
});

describe("formatTokenShort", () => {
  it("shows a whole amount without fractions and a fractional one with two to four digits", () => {
    expect(formatTokenShort("en", "4120000000", 6)).toBe("4,120");
    expect(formatTokenShort("en", "312450000000000000000", 18)).toBe("312.45");
    expect(formatTokenShort("en", "1980200000", 6)).toBe("1,980.20");
    expect(formatTokenShort("en", "400000000000000000", 18)).toBe("0.40");
    expect(formatTokenShort("en", "1234567", 6)).toBe("1.2346");
    expect(formatTokenShort("en", "0", 18)).toBe("0");
    expect(plain(formatTokenShort("ru", "1980200000", 6))).toBe("1 980,20");
  });

  it("keeps two significant digits of a small amount instead of rounding it to zero", () => {
    expect(formatTokenShort("en", "400000000000000", 18)).toBe("0.0004");
    expect(formatTokenShort("en", "21000000000000", 18)).toBe("0.000021");
  });
});

describe("formatPriceRaw", () => {
  it("shows a price in cents without rounding it to cents first", () => {
    expect(formatPriceRaw("en", "341280", 2)).toBe("$3,412.80");
    expect(formatPriceRaw("en", "1", 0)).toBe("$1.00");
    expect(formatPriceRaw("en", "8249", 4)).toBe("$0.82");
    expect(plain(formatPriceRaw("ru", "341280", 2))).toBe("3 412,80 $");
  });

  it("keeps two significant digits of a price below a cent", () => {
    expect(formatPriceRaw("en", "12", 6)).toBe("$0.000012");
  });
});

describe("formatDateTime", () => {
  it("shows the day, the short month and a 24-hour time", () => {
    const moment = "2026-11-13T19:12:00Z";
    expect(formatDateTime("en", moment, { timeZone: "UTC" })).toBe("Nov 13, 19:12");
    expect(plain(formatDateTime("ru", moment, { timeZone: "UTC" }))).toBe("13 нояб., 19:12");
  });
});

describe("formatSignedPercent", () => {
  it("shows a change with its sign and one fraction digit, zero without a sign (B03)", () => {
    expect(formatSignedPercent("en", 0.0726)).toBe("+7.3%");
    expect(formatSignedPercent("en", -0.008)).toBe("-0.8%");
    expect(formatSignedPercent("en", 0)).toBe("0%");
    expect(plain(formatSignedPercent("ru", 0.0726))).toBe("+7,3 %");
  });
});

describe("formatDay", () => {
  it("shows the day and the short month without the year (B03)", () => {
    expect(formatDay("en", "2026-11-13T21:42:00")).toBe("Nov 13");
    expect(formatDay("ru", "2026-11-13T21:42:00")).toBe("13 нояб.");
  });
});
