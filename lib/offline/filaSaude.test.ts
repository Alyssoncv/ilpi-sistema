import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { ErroDefinitivo } from "./fila";
import { adicionarSaude, enviarSaude, listarSaude, type RegistroSaude } from "./filaSaude";

describe("fila de saúde", () => {
  it("guarda sem internet, envia depois e marca erro definitivo", async () => {
    const base = { perfil_id: "p1", tabela: "sinais_vitais" as const, dados: { fc: 80 }, descricao: "FC 80" };
    await adicionarSaude({ ...base, client_id: "a", criado_em: "2026-12-09T10:00:00Z" });
    await adicionarSaude({ ...base, client_id: "b", criado_em: "2026-12-09T10:01:00Z" });
    let offline = true;
    const enviar = async (r: RegistroSaude) => {
      if (offline) throw new TypeError("Failed to fetch");
      if (r.client_id === "b") throw new ErroDefinitivo("valor inválido");
    };
    expect(await enviarSaude(enviar, "p1")).toBe(0);
    offline = false;
    expect(await enviarSaude(enviar, "p1")).toBe(1);
    const resto = await listarSaude();
    expect(resto.map((r) => [r.client_id, r.erro_definitivo])).toEqual([["b", "valor inválido"]]);
  });
});
