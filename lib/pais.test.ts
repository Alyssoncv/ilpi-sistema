import { describe, expect, it } from "vitest";
import { fimVigencia, lerMetas, patologias, perfilResidentes, situacaoPais, type ResidentePais } from "./pais";

const base: ResidentePais = {
  id: "1", nome: "A", data_nascimento: "1940-06-01", grau_dependencia: 2, diagnosticos: null, plano_saude: null, cartao_sus: null,
  sexo: "F", curatelado: false, cuidados_paliativos: false, anamnese: null, medico_responsavel: null, unidade_saude: null, hospital_referencia: null, outros_servicos: null,
};

describe("PAIS", () => {
  it("monta o perfil dos residentes", () => {
    const p = perfilResidentes([base, { ...base, id: "2", sexo: "M", data_nascimento: "1955-01-01", grau_dependencia: 3, curatelado: true }, { ...base, id: "3", data_nascimento: null, grau_dependencia: null }], "2026-12-10");
    expect(p.total).toBe(3);
    expect(p.grau).toEqual([0, 1, 1]);
    expect(p.semGrau).toBe(1);
    expect(p.sexo).toEqual({ F: 2, M: 1, sem: 0 });
    expect(p.idades).toEqual([0, 1, 1]);
    expect(p.semIdade).toBe(1);
    expect(p.curatela).toBe(1);
  });
  it("conta patologias pela anamnese, diagnósticos e registros", () => {
    const rs = [
      { ...base, anamnese: { hipertenso: { r: "sim" }, doencas_neuro: { m: ["alzheimer"] } } },
      { ...base, id: "2", diagnosticos: "HAS, Diabetes tipo 2, sequela de AVC" },
      { ...base, id: "3", man_desnutricao: true, anamnese: { consistencia: { r: "pastosa" } } },
      { ...base, id: "4" },
    ];
    const p = Object.fromEntries(patologias(rs).map((c) => [c.id, c.n]));
    expect(p.has).toBe(2);
    expect(p.dm).toBe(1);
    expect(p.demencia).toBe(1);
    expect(p.neuro).toBe(1);
    expect(p.disfagia).toBe(1);
    expect(p.desnutricao).toBe(1);
    expect(patologias(rs).find((c) => c.id === "has")?.pct).toBe(50);
  });
  it("calcula vigência e situação", () => {
    expect(fimVigencia("2026-01-01")).toBe("2027-12-31");
    expect(situacaoPais(null, [], "2026-12-10").tom).toBe("vermelho");
    const p = { vigencia_inicio: "2025-03-01", vigencia_fim: "2027-02-28" };
    expect(situacaoPais(p, [], "2026-01-10").tom).toBe("verde");
    expect(situacaoPais(p, [], "2026-03-10").tom).toBe("amarelo");
    expect(situacaoPais(p, [2026], "2026-03-10").tom).toBe("verde");
    expect(situacaoPais(p, [2026], "2027-03-01").tom).toBe("vermelho");
  });
  it("lê metas sem linhas vazias", () => {
    const v: Record<string, string> = { meta_0_meta: "Vacinar", meta_0_prazo: "abril", meta_1_meta: "" };
    expect(lerMetas((n) => v[n] ?? "", 3)).toEqual([{ meta: "Vacinar", medida: "", prazo: "abril", responsavel: "" }]);
  });
});
