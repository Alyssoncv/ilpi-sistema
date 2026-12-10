import { describe, expect, it } from "vitest";
import { faltasSentinela, formatarTaxa, mesAnterior, mesDaUrl, prazoEnvio, situacaoMes, somaAno, taxa } from "./indicadores";

describe("indicadores", () => {
  it("calcula taxa sobre residentes do dia 15", () => {
    expect(taxa(1, 40)).toBe(2.5);
    expect(taxa(1, 42)).toBe(2.38);
    expect(taxa(0, 0)).toBeNull();
    expect(formatarTaxa(2.5)).toBe("2,50%");
  });
  it("trata meses", () => {
    expect(mesDaUrl("2026-11")).toBe("2026-11-01");
    expect(mesDaUrl("2026-13")).toBeNull();
    expect(mesAnterior("2027-01-05")).toBe("2026-12-01");
    expect(prazoEnvio("2026-12-01")).toBe("2027-01-10");
    expect(situacaoMes("2026-11-01", "2026-12-10", null)).toBe("aberto");
    expect(situacaoMes("2026-11-01", "2026-12-11", null)).toBe("atrasado");
    expect(situacaoMes("2026-11-01", "2026-12-11", { enviado_em: null })).toBe("fechado");
    expect(situacaoMes("2026-11-01", "2026-12-11", { enviado_em: "2026-12-05" })).toBe("enviado");
  });
  it("lista o que falta no evento sentinela", () => {
    expect(faltasSentinela({ local: "Quarto", descricao: "x", conduta: "y", encaminhamento: "samu", comunicacoes: { vigilancia: { quando: "2026-11-05T11:00" } } })).toEqual([]);
    expect(faltasSentinela({ local: null, descricao: "x", conduta: null, encaminhamento: null, comunicacoes: {} })).toEqual(["local", "conduta", "encaminhamento", "comunicação à vigilância"]);
  });
  it("soma o ano", () => {
    const m = { residentes_dia15: 40, obitos: 1, diarreia: 0, escabiose: 0, desidratacao: 0, lesao_pressao: 1, desnutricao: 2, quedas_lesao: 0, tentativas_suicidio: 0 };
    const s = somaAno([m, { ...m, residentes_dia15: 42 }]);
    expect(s.obitos).toBe(2);
    expect(s.media_residentes).toBe(41);
  });
});
