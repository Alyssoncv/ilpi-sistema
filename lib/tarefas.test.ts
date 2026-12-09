import { describe, expect, it } from "vitest";
import { agruparPorSituacao, diaLocal, limitesDoDia, situacao, validarRegistro } from "./tarefas";

const t = (prazo: string, status = "pendente" as const, tolerancia_min = 60) => ({ prazo, status, tolerancia_min });

describe("situacao", () => {
  const agora = new Date("2026-12-09T12:00:00Z"); // 09:00 em São Paulo
  it("atrasada depois da tolerância", () => {
    expect(situacao(t("2026-12-09T10:30:00Z", "pendente", 60), agora)).toBe("atrasada");
  });
  it("agora dentro da tolerância ou até 1h antes", () => {
    expect(situacao(t("2026-12-09T11:30:00Z"), agora)).toBe("agora");
    expect(situacao(t("2026-12-09T12:45:00Z"), agora)).toBe("agora");
  });
  it("mais tarde quando faltam mais de 1h", () => {
    expect(situacao(t("2026-12-09T14:00:00Z"), agora)).toBe("mais_tarde");
  });
  it("devolvida e concluídas", () => {
    expect(situacao({ ...t("2026-12-09T10:00:00Z"), status: "devolvida" }, agora)).toBe("devolvida");
    expect(situacao({ ...t("2026-12-09T10:00:00Z"), status: "aprovada" }, agora)).toBe("concluida");
  });
  it("agrupa na ordem de prioridade", () => {
    const g = agruparPorSituacao(
      [t("2026-12-09T14:00:00Z"), t("2026-12-09T09:00:00Z"), t("2026-12-09T12:00:00Z")],
      agora,
    );
    expect(g.map((x) => x.situacao)).toEqual(["atrasada", "agora", "mais_tarde"]);
  });
});

describe("datas em São Paulo", () => {
  it("dia local vira à meia-noite de Brasília", () => {
    expect(diaLocal(new Date("2026-12-10T02:59:00Z"))).toBe("2026-12-09");
    expect(diaLocal(new Date("2026-12-10T03:00:00Z"))).toBe("2026-12-10");
  });
  it("limites do dia", () => {
    expect(limitesDoDia("2026-12-09")).toEqual({
      inicio: "2026-12-09T03:00:00.000Z",
      fim: "2026-12-10T03:00:00.000Z",
    });
  });
});

describe("validarRegistro", () => {
  it("exige foto quando pedido", () => {
    expect(validarRegistro("uma", "realizada", [], "")).toBe("Falta a foto.");
    expect(validarRegistro("uma", "realizada", ["unica"], "")).toBeNull();
    expect(validarRegistro("antes_depois", "realizada", ["antes"], "")).toBe("Falta a foto de depois.");
  });
  it("exige motivo quando não realizada", () => {
    expect(validarRegistro("uma", "nao_realizada", [], " ")).toMatch(/motivo/);
    expect(validarRegistro("uma", "nao_realizada", [], "Residente no hospital")).toBeNull();
  });
});
