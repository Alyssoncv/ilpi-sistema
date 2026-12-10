import { describe, expect, it } from "vitest";
import { calcularMorse, proximaMorse, riscoMorse } from "./morse";

describe("Morse", () => {
  it("soma e classifica pelas faixas do modelo", () => {
    expect(calcularMorse({ historico: 0, diagnostico: 0, auxilio: 0, acesso: 0, marcha: 0, mental: 0 })).toEqual({ pontos: 0, risco: "baixo" });
    expect(calcularMorse({ historico: 25, diagnostico: 0, auxilio: 0, acesso: 0, marcha: 0, mental: 0 })).toEqual({ pontos: 25, risco: "moderado" });
    expect(calcularMorse({ historico: 25, diagnostico: 15, auxilio: 30, acesso: 20, marcha: 20, mental: 15 })).toEqual({ pontos: 125, risco: "alto" });
    expect(riscoMorse(44)).toBe("moderado");
    expect(riscoMorse(45)).toBe("alto");
  });
  it("recusa item faltando ou valor fora da escala", () => {
    expect(calcularMorse({ historico: 25 })).toBeNull();
    expect(calcularMorse({ historico: 24, diagnostico: 0, auxilio: 0, acesso: 0, marcha: 0, mental: 0 })).toBeNull();
  });
  it("próxima avaliação em 30 dias", () => {
    expect(proximaMorse("2026-12-10")).toBe("2027-01-09");
  });
});
