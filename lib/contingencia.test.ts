import { describe, expect, it } from "vitest";
import { CENARIOS, lerContatos, maisUmAno, situacaoRevisao } from "./contingencia";

describe("contingência", () => {
  it("tem cenários com ações", () => {
    expect(CENARIOS.length).toBeGreaterThanOrEqual(6);
    expect(CENARIOS.every((c) => c.acoes.length > 20)).toBe(true);
  });
  it("lê contatos sem linhas vazias", () => {
    const v: Record<string, string> = { contato_0_nome: "SAMU", contato_0_telefone: "192", contato_1_nome: "" };
    expect(lerContatos((n) => v[n] ?? "", 2)).toEqual([{ nome: "SAMU", telefone: "192" }]);
  });
  it("calcula revisão", () => {
    expect(situacaoRevisao(null, "2026-12-10")).toBe("sem");
    expect(situacaoRevisao("2026-12-01", "2026-12-10")).toBe("vencida");
    expect(situacaoRevisao("2026-12-30", "2026-12-10")).toBe("vencendo");
    expect(situacaoRevisao("2027-12-10", "2026-12-10")).toBe("em_dia");
    expect(maisUmAno("2028-02-29")).toBe("2029-02-28");
  });
});
