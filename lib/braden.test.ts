import { describe, expect, it } from "vitest";
import { calcularBraden, diasReavaliacaoBraden, proximaBraden, riscoBraden } from "./braden";

describe("Braden", () => {
  it("soma e classifica (menor = mais risco)", () => {
    expect(calcularBraden({ percepcao: 1, umidade: 1, atividade: 1, mobilidade: 1, nutricao: 1, friccao: 1 })).toEqual({ pontos: 6, risco: "muito_alto" });
    expect(calcularBraden({ percepcao: 4, umidade: 4, atividade: 4, mobilidade: 4, nutricao: 4, friccao: 3 })).toEqual({ pontos: 23, risco: "sem_risco" });
    expect([9, 10, 12, 13, 14, 15, 18, 19].map(riscoBraden)).toEqual(["muito_alto", "alto", "alto", "moderado", "moderado", "baixo", "baixo", "sem_risco"]);
  });
  it("recusa item faltando ou fora da escala", () => {
    expect(calcularBraden({ percepcao: 4 })).toBeNull();
    expect(calcularBraden({ percepcao: 4, umidade: 4, atividade: 4, mobilidade: 4, nutricao: 4, friccao: 4 })).toBeNull();
  });
  it("intervalo pela deambulação e grau", () => {
    expect(diasReavaliacaoBraden("acamado", 3)).toBe(7);
    expect(diasReavaliacaoBraden("cadeira", 2)).toBe(7);
    expect(diasReavaliacaoBraden("equipamento", 2)).toBe(15);
    expect(diasReavaliacaoBraden(undefined, 1)).toBe(30);
    expect(diasReavaliacaoBraden(undefined, null)).toBe(30);
    expect(proximaBraden("2026-12-10", 7)).toBe("2026-12-17");
  });
});
