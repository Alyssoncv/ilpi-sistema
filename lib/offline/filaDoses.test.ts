import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { ErroDefinitivo } from "./fila";
import { adicionarDose, enviarDoses, listarDoses, removerDose, type DosePendente } from "./filaDoses";

const base = {
  perfil_id: "p1",
  prescricao_id: "rx1",
  previsto_em: "2026-12-09T11:00:00.000Z",
  resultado: "dado" as const,
  motivo: "",
  observacao: "",
  administrado_em: "2026-12-09T11:02:00.000Z",
  descricao: "Losartana",
};

describe("fila de doses", () => {
  beforeEach(async () => {
    for (const d of await listarDoses()) await removerDose(d.client_id);
  });

  it("envia e remove; para na falta de conexão sem perder", async () => {
    await adicionarDose({ ...base, client_id: "a" });
    await adicionarDose({ ...base, client_id: "b", administrado_em: "2026-12-09T11:03:00.000Z" });
    let offline = true;
    const enviados: string[] = [];
    const enviar = async (d: DosePendente) => {
      if (offline) throw new TypeError("Failed to fetch");
      enviados.push(d.client_id);
    };
    expect(await enviarDoses(enviar, "p1")).toBe(0);
    expect((await listarDoses()).length).toBe(2);
    offline = false;
    expect(await enviarDoses(enviar, "p1")).toBe(2);
    expect(enviados).toEqual(["a", "b"]);
    expect(await listarDoses()).toEqual([]);
  });

  it("guarda erro definitivo e não envia de outra pessoa", async () => {
    await adicionarDose({ ...base, client_id: "c" });
    await adicionarDose({ ...base, client_id: "d", perfil_id: "p2" });
    await enviarDoses(async () => {
      throw new ErroDefinitivo("Esta dose já foi registrada por outra pessoa");
    }, "p1");
    const lista = await listarDoses();
    expect(lista.find((d) => d.client_id === "c")?.erro_definitivo).toMatch(/já foi registrada/);
    expect(lista.find((d) => d.client_id === "d")?.tentativas).toBe(0);
  });
});
