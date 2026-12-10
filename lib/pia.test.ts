import { describe, expect, it } from "vitest";
import { idade, proximaRevisaoPia } from "./pia";

describe("PIA", () => {
  it("próxima revisão em 3 meses", () => {
    expect(proximaRevisaoPia("2026-12-10")).toBe("2027-03-10");
    expect(proximaRevisaoPia("2026-11-30")).toBe("2027-02-28");
  });
  it("idade", () => {
    expect(idade("1938-04-12", "2026-12-10")).toBe(88);
    expect(idade("1938-12-11", "2026-12-10")).toBe(87);
    expect(idade(null, "2026-12-10")).toBeNull();
  });
});
