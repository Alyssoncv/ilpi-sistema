import { describe, expect, it } from "vitest";
import { faltaAgua, mediaAceitacao, proximoDecubito, ultimaPorRefeicao } from "./cuidados";

describe("cuidados", () => {
  it("vale o último registro da refeição", () => {
    const r = ultimaPorRefeicao([
      { refeicao: "almoco", aceitacao: 25, registrado_em: "2026-12-10T15:00:00Z" },
      { refeicao: "almoco", aceitacao: 75, registrado_em: "2026-12-10T15:10:00Z" },
      { refeicao: "cafe", aceitacao: 100, registrado_em: "2026-12-10T11:00:00Z" },
    ]);
    expect(r).toEqual({ almoco: 75, cafe: 100 });
    expect(mediaAceitacao(r)).toBe(88);
    expect(mediaAceitacao({})).toBeNull();
  });
  it("próximo decúbito", () => {
    const agora = new Date("2026-12-10T15:00:00Z");
    expect(proximoDecubito(null, null, agora)).toBeNull();
    expect(proximoDecubito(null, 2, agora)).toEqual({ quando: agora, atrasado: true });
    expect(proximoDecubito("2026-12-10T14:00:00Z", 2, agora)).toEqual({ quando: new Date("2026-12-10T16:00:00Z"), atrasado: false });
    expect(proximoDecubito("2026-12-10T12:30:00Z", 2, agora)?.atrasado).toBe(true);
  });
  it("falta de água", () => {
    expect(faltaAgua(1200, 1500)).toBe(300);
    expect(faltaAgua(1800, 1500)).toBe(0);
  });
});

import { faixaDecubito, horaSP, limitesMes, momentoAgua } from "./cuidados";
describe("planilhas", () => {
  it("hora local e colunas", () => {
    expect(horaSP("2026-12-10T15:30:00Z")).toBe(12);
    expect(horaSP("2026-12-10T02:30:00Z")).toBe(23);
    expect([7, 10, 12, 15, 18, 21, 23, 2].map(momentoAgua)).toEqual(["cafe", "colacao", "almoco", "lanche", "jantar", "ceia", "ceia", "cafe"]);
    expect([0, 1, 13, 23].map(faixaDecubito)).toEqual([0, 0, 12, 22]);
  });
  it("limites do mês", () => {
    expect(limitesMes("2026-02")).toEqual({ primeiro: "2026-02-01", ultimo: "2026-02-28", inicio: "2026-02-01T03:00:00.000Z", fim: "2026-03-01T03:00:00.000Z" });
  });
});
