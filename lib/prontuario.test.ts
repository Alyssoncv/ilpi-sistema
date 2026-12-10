import { describe, expect, it } from "vitest";
import { foraDaFaixa, janelaTurno, lerNumero, passagemAtual, turnoVizinho, validarSinais } from "./prontuario";

describe("prontuário", () => {
  it("lê números com vírgula", () => {
    expect(lerNumero("37,8")).toBe(37.8);
    expect(lerNumero("")).toBeNull();
    expect(lerNumero("abc")).toBeNaN();
  });
  it("valida e converte pressão 12 por 8", () => {
    expect(validarSinais({ pa_sistolica: "12", pa_diastolica: "8" })).toEqual({ valores: { pa_sistolica: 120, pa_diastolica: 80 } });
    expect(validarSinais({ pa_sistolica: "120" })).toHaveProperty("erro");
    expect(validarSinais({})).toHaveProperty("erro");
    expect(validarSinais({ fc: "80,5" })).toHaveProperty("erro");
  });
  it("usa faixa do residente ou a padrão", () => {
    expect(foraDaFaixa({ spo2: 89, temperatura: 37.8 })).toEqual(["spo2", "temperatura"]);
    expect(foraDaFaixa({ spo2: 89 }, { spo2: { minimo: 88, maximo: 100 } })).toEqual([]);
  });
  it("janela e escolha do turno", () => {
    expect(janelaTurno("2026-12-09", "noturno")).toEqual({ inicio: "2026-12-09T22:00:00.000Z", fim: "2026-12-10T10:00:00.000Z" });
    expect(passagemAtual(new Date("2026-12-10T10:30:00Z"))).toEqual({ dia: "2026-12-09", turno: "noturno" }); // 07:30
    expect(passagemAtual(new Date("2026-12-10T21:50:00Z"))).toEqual({ dia: "2026-12-10", turno: "diurno" }); // 18:50
    expect(passagemAtual(new Date("2026-12-10T05:00:00Z"))).toEqual({ dia: "2026-12-09", turno: "diurno" }); // 02:00
    expect(turnoVizinho("2026-12-09", "noturno", 1)).toEqual({ dia: "2026-12-10", turno: "diurno" });
    expect(turnoVizinho("2026-12-10", "diurno", -1)).toEqual({ dia: "2026-12-09", turno: "noturno" });
  });
});
