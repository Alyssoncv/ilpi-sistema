import { describe, expect, it } from "vitest";
import { cobertura, statusVacina, type RegistroVacina } from "./vacinas";

const r = (vacina: RegistroVacina["vacina"], data: string, situacao: RegistroVacina["situacao"] = "aplicada"): RegistroVacina => ({ vacina, data, situacao });

describe("vacinas", () => {
  it("gripe anual e covid a cada 6 meses", () => {
    expect(statusVacina("influenza", [r("influenza", "2026-04-15")], "2026-12-10")).toEqual({ status: "em_dia", data: "2026-04-15" });
    expect(statusVacina("influenza", [r("influenza", "2025-04-15")], "2026-12-10").status).toBe("vencida");
    expect(statusVacina("covid", [r("covid", "2026-05-01")], "2026-12-10").status).toBe("vencida");
    expect(statusVacina("covid", [r("covid", "2026-09-01")], "2026-12-10").status).toBe("em_dia");
  });
  it("vale o registro mais recente; recusa e sem registro", () => {
    expect(statusVacina("covid", [r("covid", "2026-09-01"), r("covid", "2026-11-01", "recusa")], "2026-12-10").status).toBe("recusa");
    expect(statusVacina("pneumococica", [r("pneumococica", "2020-01-01")], "2026-12-10").status).toBe("registrada");
    expect(statusVacina("hepatite_b", [], "2026-12-10")).toEqual({ status: "sem_registro", data: null });
  });
  it("cobertura", () => {
    expect(cobertura("influenza", [[r("influenza", "2026-04-15")], [], [r("influenza", "2026-04-01", "recusa")]], "2026-12-10")).toBe(33);
    expect(cobertura("influenza", [], "2026-12-10")).toBeNull();
  });
});
