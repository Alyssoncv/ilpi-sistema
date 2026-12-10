import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { inferirData, segundaDaSemana, separarPastosa, sugerirVespera } from "./cardapio";
import { lerPdfCardapio } from "./cardapio-pdf";

describe("leitura do PDF do cardápio", () => {
  it("lê os 7 dias e as 6 refeições do cardápio de exemplo", async () => {
    const bytes = new Uint8Array(readFileSync(new URL("./__fixtures__/cardapio-exemplo.pdf", import.meta.url)));
    const lido = await lerPdfCardapio(bytes, new Date("2026-12-10T12:00:00Z"));
    expect(lido.semana).toBe("2026-12-14");
    expect(lido.itens).toHaveLength(42);
    const item = (dia: number, ref: string) => lido.itens.find((i) => i.dia === dia && i.refeicao === ref)!;
    expect(item(0, "cafe")).toEqual({ dia: 0, refeicao: "cafe", prato: "Pão com ovo, leite com achocolatado", pastosa: "mingau de maisena" });
    expect(item(0, "almoco").prato).toBe(
      "Arroz com milho, feijão, macarrão ao molho de tomate, frango assado com batat inglesa, e carne moída ao molho. Salada: Alface, repolho e pepino",
    );
    expect(item(0, "ceia").prato).toBe("Bolacha com chá");
    expect(item(1, "colacao")).toMatchObject({ prato: "Banana", pastosa: "vitamina de banana" });
    expect(item(3, "colacao")).toMatchObject({ prato: "Abacate com uma colher rasa de leite em pó", pastosa: "vitamina de abacate" });
    expect(item(3, "lanche")).toMatchObject({ prato: "Bolo com suco de abacaxi", pastosa: "mingau de aveia" });
    expect(item(5, "colacao")).toMatchObject({ prato: "Mamão", pastosa: "suco de mamão" });
    expect(item(6, "lanche")).toMatchObject({ prato: "Bolo com chá gelado", pastosa: "vitamina de banana com mamão" });
    expect(item(6, "jantar").prato).toBe("kibebe: Mandioca com carne moída");
  });
});

describe("dieta pastosa", () => {
  it("separa a versão (boca: ...)", () => {
    expect(separarPastosa("Gelatina (boca: vitamina de banana com mamão)")).toEqual({ prato: "Gelatina", pastosa: "vitamina de banana com mamão" });
    expect(separarPastosa("Bolo com chá gelado (boca: vitamina de banana com mamão).")).toEqual({
      prato: "Bolo com chá gelado",
      pastosa: "vitamina de banana com mamão",
    });
    expect(separarPastosa("Sopa de legumes")).toEqual({ prato: "Sopa de legumes", pastosa: "" });
  });
});

describe("datas", () => {
  it("escolhe o ano mais próximo", () => {
    expect(inferirData(14, 12, new Date("2026-12-10T12:00:00Z"))).toBe("2026-12-14");
    expect(inferirData(4, 1, new Date("2026-12-30T12:00:00Z"))).toBe("2027-01-04");
    expect(segundaDaSemana("2026-12-17")).toBe("2026-12-14");
    expect(segundaDaSemana("2026-12-20")).toBe("2026-12-14");
  });
});

describe("véspera", () => {
  it("sugere descongelar e deixar o feijão de molho no dia anterior", () => {
    const s = sugerirVespera([
      { dia: 0, refeicao: "almoco", prato: "Arroz, feijão, frango assado e carne moída ao molho", pastosa: "" },
      { dia: 1, refeicao: "cafe", prato: "Pão com ovo", pastosa: "" },
    ]);
    expect(s).toEqual([{ dia: -1, texto: "Descongelar frango e carne moída; deixar o feijão de molho para segunda." }]);
  });
});
