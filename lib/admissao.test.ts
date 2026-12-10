import { describe, expect, it } from "vitest";
import { ANAMNESE, lerAnamnese, lerAtividades, progressoFicha, textoResposta } from "./admissao";
import { dependencias, sugerirGrau } from "./dependencia";

const todos = (v: string) => ({
  alimentacao: v, banho: v, vestuario: v, higiene: v, transferencia: v,
  continencia: v === "independente" ? "continente" : "incontinente",
  deambulacao: v === "independente" ? "independente" : "acamado",
});

describe("sugerirGrau", () => {
  it("independente em tudo é Grau I, mesmo com andador", () => {
    expect(sugerirGrau({ ...todos("independente"), deambulacao: "equipamento" }, false)).toBe(1);
  });
  it("até 3 dependências é Grau II", () => {
    const r = { ...todos("independente"), banho: "supervisao", continencia: "parcial", deambulacao: "cadeira" };
    expect(dependencias(r)).toEqual(["banho", "continencia", "deambulacao"]);
    expect(sugerirGrau(r, false)).toBe(2);
  });
  it("4 ou mais dependências ou cognitivo é Grau III", () => {
    expect(sugerirGrau({ ...todos("independente"), banho: "auxilio", vestuario: "auxilio", higiene: "auxilio", alimentacao: "supervisao" }, false)).toBe(3);
    expect(sugerirGrau(todos("independente"), true)).toBe(3);
  });
  it("sem todas as respostas não sugere", () => {
    expect(sugerirGrau({ banho: "auxilio" }, false)).toBeNull();
    expect(sugerirGrau({ ...todos("independente"), banho: "xyz" }, false)).toBeNull();
  });
});

describe("anamnese", () => {
  it("lê respostas válidas e ignora vazias e inválidas", () => {
    const campos: Record<string, string> = { a_quedas: "sim", d_quedas: " 2 em 2025 ", a_fuma: "talvez", a_consistencia: "pastosa", a_via_alimentar: "xx", a_copos_agua: "6" };
    const a = lerAnamnese((n) => campos[n] ?? "", (n) => (n === "a_doencas_neuro" ? ["alzheimer", "hack"] : []));
    expect(a).toEqual({ quedas: { r: "sim", d: "2 em 2025" }, consistencia: { r: "pastosa" }, copos_agua: { r: "6" }, doencas_neuro: { m: ["alzheimer"] } });
  });
  it("monta o texto da resposta", () => {
    const p = ANAMNESE[0].perguntas.find((x) => x.id === "quedas")!;
    expect(textoResposta(p, { r: "sim", d: "2 em 2025" })).toBe("Sim: 2 em 2025");
    expect(textoResposta(p, undefined)).toBe("não informado");
    const m = ANAMNESE[2].perguntas.find((x) => x.id === "doencas_neuro")!;
    expect(textoResposta(m, { m: ["alzheimer", "depressao"] })).toBe("Alzheimer, Depressão");
  });
  it("ids das perguntas são únicos", () => {
    const ids = ANAMNESE.flatMap((s) => s.perguntas.map((p) => p.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("atividades e progresso", () => {
  it("descarta linhas sem atividade", () => {
    expect(lerAtividades(["Caminhada", " ", "Bingo"], ["3x semana", "x", ""], ["Mobilidade", "", "Convívio"])).toEqual([
      { atividade: "Caminhada", frequencia: "3x semana", objetivo: "Mobilidade" },
      { atividade: "Bingo", frequencia: "", objetivo: "Convívio" },
    ]);
  });
  it("conta campos preenchidos", () => {
    expect(progressoFicha(null, 0)).toEqual({ feitos: 0, total: 18 });
    expect(progressoFicha({ documento: "RG", renda: ["bpc"], manutencao_paga_por: [] }, 2).feitos).toBe(3);
  });
});
