import { describe, expect, it } from "vitest";
import { ordenar, situacaoDocumento, validadeSugerida } from "./documentos";

describe("documentos", () => {
  it("classifica a validade", () => {
    expect(situacaoDocumento(null, "2026-12-10")).toBe("sem_validade");
    expect(situacaoDocumento("2026-12-09", "2026-12-10")).toBe("vencido");
    expect(situacaoDocumento("2027-01-09", "2026-12-10")).toBe("vencendo");
    expect(situacaoDocumento("2027-01-10", "2026-12-10")).toBe("em_dia");
  });
  it("sugere validade pelo tipo", () => {
    expect(validadeSugerida("dedetizacao", "2026-08-31")).toBe("2027-02-28");
    expect(validadeSugerida("alvara_sanitario", "2026-12-10")).toBe("2027-12-10");
    expect(validadeSugerida("cnpj", "2026-12-10")).toBeNull();
  });
  it("ordena por vencimento", () => {
    const xs = ordenar([{ nome: "B", validade: null }, { nome: "A", validade: "2027-01-01" }, { nome: "C", validade: "2026-01-01" }]);
    expect(xs.map((x) => x.nome)).toEqual(["C", "A", "B"]);
  });
});
