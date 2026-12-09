import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { adicionar, caminhoFoto, ErroDefinitivo, listar, processar, remover, type Enviador } from "./fila";

const base = {
  perfil_id: "p1",
  tarefa_id: "t1",
  titulo: "Banho",
  resultado: "realizada" as const,
  observacao: "",
  executado_em: "2026-12-09T11:00:00.000Z",
};

function enviadorFake() {
  const fotos: string[] = [];
  const registros: string[] = [];
  let offline = false;
  let falhaDefinitiva: string | null = null;
  const e: Enviador = {
    async enviarFoto(caminho) {
      if (offline) throw new TypeError("Failed to fetch");
      fotos.push(caminho);
    },
    async registrar(r) {
      if (offline) throw new TypeError("Failed to fetch");
      if (falhaDefinitiva) throw new ErroDefinitivo(falhaDefinitiva);
      registros.push(r.client_id);
    },
  };
  return {
    e,
    fotos,
    registros,
    setOffline: (v: boolean) => (offline = v),
    setFalha: (m: string | null) => (falhaDefinitiva = m),
  };
}

describe("fila offline", () => {
  beforeEach(async () => {
    for (const r of await listar()) await remover(r.client_id);
  });

  it("guarda o registro com a foto e envia quando houver conexão", async () => {
    const f = enviadorFake();
    f.setOffline(true);
    await adicionar({ ...base, client_id: "c1", fotos: [{ tipo: "unica", blob: new Blob(["x"]) }] });

    let res = await processar(f.e, "p1");
    expect(res).toEqual({ enviados: 0, pendentes: 1, comErro: 0 });
    expect((await listar())[0].tentativas).toBe(1);

    f.setOffline(false);
    res = await processar(f.e, "p1");
    expect(res).toEqual({ enviados: 1, pendentes: 0, comErro: 0 });
    expect(f.fotos).toEqual([caminhoFoto("t1", "c1", "unica")]);
    expect(f.registros).toEqual(["c1"]);
    expect(await listar()).toHaveLength(0);
  });

  it("separa erros definitivos e segue enviando os outros", async () => {
    const f = enviadorFake();
    await adicionar({ ...base, client_id: "a", executado_em: "2026-12-09T10:00:00.000Z", fotos: [] });
    await adicionar({ ...base, client_id: "b", executado_em: "2026-12-09T11:00:00.000Z", fotos: [] });
    f.setFalha("Esta tarefa já foi registrada");
    let res = await processar(f.e, "p1");
    expect(res).toEqual({ enviados: 0, pendentes: 0, comErro: 2 });
    f.setFalha(null);
    res = await processar(f.e, "p1");
    expect(res.comErro).toBe(2); // não tenta de novo sozinho
    expect((await listar())[0].erro_definitivo).toBe("Esta tarefa já foi registrada");
  });

  it("só envia registros de quem está logado", async () => {
    const f = enviadorFake();
    await adicionar({ ...base, client_id: "outro", perfil_id: "p2", fotos: [] });
    const res = await processar(f.e, "p1");
    expect(res).toEqual({ enviados: 0, pendentes: 0, comErro: 0 });
    expect(await listar()).toHaveLength(1);
  });

  it("não envia em dobro quando chamado duas vezes ao mesmo tempo", async () => {
    const f = enviadorFake();
    await adicionar({ ...base, client_id: "d", fotos: [] });
    await Promise.all([processar(f.e, "p1"), processar(f.e, "p1")]);
    expect(f.registros).toEqual(["d"]);
  });
});
