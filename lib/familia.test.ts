import { describe, expect, it } from "vitest";
import { chamarResidente, contatosFamilia, textoIntercorrencia, textoResumo } from "./familia";

describe("família", () => {
  it("junta contatos sem repetir", () => {
    const c = contatosFamilia({ responsavel_nome: "Carla Souza", responsavel_telefone: "(62) 99999-0000" }, [
      { nome: "Carla", parentesco: "Filha", telefone: "62999990000" },
      { nome: "Pedro", parentesco: "Neto", telefone: "123" },
      { nome: "João", parentesco: "Filho", telefone: "(62) 98888-1111" },
    ]);
    expect(c.map((x) => x.nome)).toEqual(["Carla Souza", "João"]);
  });
  it("monta o resumo do mês", () => {
    const t = textoResumo({
      instituicao: "Lar Recanto do Sossego",
      residente: "Maria Aparecida",
      destinatario: "Carla Souza",
      mesNome: "novembro",
      atividades: ["Crochê", "Crochê", "Bingo"],
      aceitacaoMedia: 82,
      aguaMediaMl: 1350,
      metaAguaMl: 1500,
      intercorrencias: [],
      vacinas: [],
    });
    expect(t).toContain("Olá, Carla!");
    expect(t).toContain("3 atividades: Crochê, Bingo");
    expect(t).toContain("1,4 litro");
    expect(t).toContain("Sem ocorrências");
  });
  it("chama o residente pelo nome", () => {
    expect(chamarResidente("Dona Maria Aparecida")).toBe("Dona Maria");
    expect(chamarResidente("Antônio Ferreira")).toBe("Antônio");
  });
  it("monta o aviso de ocorrência", () => {
    const t = textoIntercorrencia({ instituicao: "Lar", residente: "Maria A", destinatario: null, categoria: "Febre", quando: "hoje às 10:20", texto: "Medicada conforme receita." });
    expect(t).toContain("hoje às 10:20, Maria teve: febre.");
  });
});
