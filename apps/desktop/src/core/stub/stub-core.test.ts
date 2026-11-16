import { describe, expect, it } from "vitest";
import { createStubCore } from "./stub-core";

describe("createStubCore", () => {
  it("offers the dev service built from the URL query", () => {
    const services = createStubCore("?screen=unlock&state=error&lang=ru");
    expect(services.dev).toMatchObject({ screen: "unlock", state: "error", lang: "ru" });
  });
});
