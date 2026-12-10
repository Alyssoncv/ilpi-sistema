import { describe, expect, it } from "vitest";
import { calcularMan, lerHorarios, proximaMan } from "./nutricao";

const triagemBoa = { a: 2, b: 3, c: 2, d: 2, e: 2 };
const globalBoa = { g: 0, h: 1, i: 1, j: 2, k: 1, l: 1, m: 1, n: 2, o: 2, p: 1 };

describe("MAN", () => {
  it("só a triagem, com IMC", () => {
    const r = calcularMan({ respostas: triagemBoa, pesoKg: 60, alturaM: 1.6 }, false);
    expect(r).toMatchObject({ imc: 23.4, f: 3, triagem: 14, total: null, classificacao: "normal" });
  });
  it("triagem sem IMC usa a panturrilha", () => {
    const r = calcularMan({ respostas: { a: 1, b: 1, c: 1, d: 0, e: 1 }, circPanturrilhaCm: 29 }, false);
    expect(r).toMatchObject({ imc: null, f: 0, triagem: 4, classificacao: "desnutricao" });
  });
  it("completa soma 30 pontos no máximo e classifica", () => {
    const r = calcularMan({ respostas: { ...triagemBoa, ...globalBoa, g: 1, p: 2 }, pesoKg: 60, alturaM: 1.6, circBracoCm: 25, circPanturrilhaCm: 33 }, true);
    expect(r).toMatchObject({ triagem: 14, q: 1, r: 1, total: 30, classificacao: "normal" });
    const risco = calcularMan(
      { respostas: { a: 1, b: 2, c: 1, d: 2, e: 1, ...globalBoa, k: 0.5, m: 0.5, p: 0.5 }, pesoKg: 45, alturaM: 1.55, circBracoCm: 21.5, circPanturrilhaCm: 30 },
      true,
    );
    // triagem 7 + IMC 18,7 (0) = 7; global 0+1+1+2+0,5+1+0,5+2+2+0,5 = 10,5; Q 0,5; R 0 -> 18
    expect(risco).toMatchObject({ imc: 18.7, triagem: 7, total: 18, classificacao: "risco" });
  });
  it("aponta o que falta", () => {
    expect(calcularMan({ respostas: { a: 1 } }, false)).toBe("Responda a pergunta B.");
    expect(calcularMan({ respostas: triagemBoa }, false)).toMatch(/peso e altura/);
    expect(calcularMan({ respostas: { ...triagemBoa, ...globalBoa }, pesoKg: 60, alturaM: 1.6, circPanturrilhaCm: 33 }, true)).toMatch(/braço/);
  });
  it("próxima MAN 2 meses depois", () => {
    expect(proximaMan("2026-12-10")).toBe("2027-02-10");
    expect(proximaMan("2026-12-31")).toBe("2027-02-28");
  });
  it("lê horários", () => {
    expect(lerHorarios("15, 10:00")).toEqual(["10:00", "15:00"]);
    expect(lerHorarios("8h")).toEqual(["08:00"]);
    expect(lerHorarios("25:00")).toBeNull();
  });
});
