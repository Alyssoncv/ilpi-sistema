import { describe, expect, it } from "vitest";
import { acabaEm, contagemPendente, linkWhatsApp, modoSugerido, qtdDaDose, situacaoValidade, textoPedidoFamilia, textoSaldo } from "./estoque";

describe("estoque", () => {
  it("entende a quantidade por dose", () => {
    expect(qtdDaDose("1 comprimido")).toBe(1);
    expect(qtdDaDose("1/2 comprimido")).toBe(0.5);
    expect(qtdDaDose("meio comprimido")).toBe(0.5);
    expect(qtdDaDose("20 gotas")).toBeNull();
    expect(modoSugerido("20 gotas", null)).toBe("frasco");
    expect(modoSugerido("1 comprimido", "50 mg")).toBe("unidade");
  });
  it("validade e contagem", () => {
    expect(situacaoValidade("2026-12-01", "2026-12-10")).toBe("vencido");
    expect(situacaoValidade("2027-01-05", "2026-12-10")).toBe("vence_logo");
    expect(situacaoValidade("2027-03-01", "2026-12-10")).toBe("vence_logo");
    expect(situacaoValidade("2027-06-01", "2026-12-10")).toBeNull();
    const agora = new Date("2026-12-10T12:00:00Z");
    expect(contagemPendente({ controle: "nenhum", ultima_contagem: null }, agora)).toBe(false);
    expect(contagemPendente({ controle: "azul", ultima_contagem: null }, agora)).toBe(true);
    expect(contagemPendente({ controle: "azul", ultima_contagem: "2026-12-05T12:00:00Z" }, agora)).toBe(false);
  });
  it("texto para a família e link", () => {
    expect(acabaEm(8, "2026-12-10")).toBe("2026-12-18");
    const t = textoPedidoFamilia("Maria Aparecida", "Ana Souza", [{ nome: "Losartana 50 mg", modo: "unidade", dias_restantes: 8 }], "2026-12-10");
    expect(t).toContain("Olá, Ana!");
    expect(t).toContain("Losartana 50 mg (dá até 18/12)");
    expect(linkWhatsApp("(11) 98888-0000", "oi")).toBe("https://wa.me/5511988880000?text=oi");
    expect(linkWhatsApp("123", "oi")).toBeNull();
    expect(textoSaldo({ modo: "unidade", saldo: 13, dias_restantes: 6 })).toBe("13 unidades · dá para 6 dias");
  });
});
