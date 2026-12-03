import { describe, expect, it } from "vitest";
import { contractError, contractOf, refusalOf } from "./add-token-state";

const CONTRACT = "0x4444444444444444444444444444444444444444";

describe("the contract of «Add token by contract»", () => {
  it("takes 0x and 40 hexadecimal characters, spaces around them cut", () => {
    expect(contractOf(` ${CONTRACT} `)).toBe(CONTRACT);
    expect(contractOf("0xABCDEFabcdef0123456789000000000000000000")).not.toBeNull();
    expect(contractOf("0x12")).toBeNull();
    expect(contractOf(CONTRACT.slice(2))).toBeNull();
    expect(contractOf(`${CONTRACT}0`)).toBeNull();
  });

  it("says nothing about an empty field and names the rule for anything else that is not a contract", () => {
    expect(contractError("", null)).toBeUndefined();
    expect(contractError(CONTRACT, null)).toBeUndefined();
    expect(contractError("0x12", null)).toBe("wl.tok.err.contract");
    expect(contractError(CONTRACT, "NotAContract")).toBe("wl.tok.err.contract");
  });
});

describe("a refusal of the core", () => {
  it("reads in the words of its reason, a silent node and anything else in the shared ones", () => {
    expect(refusalOf("NotAToken")).toBe("wl.tok.err.notToken");
    expect(refusalOf("TokenListed")).toBe("wl.tok.err.listed");
    expect(refusalOf("TokenLimit")).toBe("wl.tok.err.limit");
    expect(refusalOf("NetworkUnavailable")).toBe("rn.err.rpc");
    expect(refusalOf("Locked")).toBe("wl.error.text");
    expect(refusalOf(new Error("x"))).toBe("wl.error.text");
  });

  it("about the field shows under the field, not in the banner", () => {
    expect(refusalOf("NotAContract")).toBeNull();
  });
});
