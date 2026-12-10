import { describe, expect, it } from "vitest";
import { LIMITE_INATIVIDADE_GESTOR_MS, sessaoExpirada } from "./sessao-regras";

describe("sessaoExpirada", () => {
  const agora = 1_000_000_000_000;
  it("colaborador nunca expira por inatividade", () => {
    expect(sessaoExpirada("colaborador", String(agora - 30 * 86_400_000), agora)).toBe(false);
  });
  it("gestor expira depois de 12 horas sem uso", () => {
    expect(sessaoExpirada("admin", String(agora - LIMITE_INATIVIDADE_GESTOR_MS - 1), agora)).toBe(true);
    expect(sessaoExpirada("supervisor", String(agora - 2 * 60_000), agora)).toBe(false);
  });
  it("sem registro de atividade não expira", () => {
    expect(sessaoExpirada("admin", null, agora)).toBe(false);
    expect(sessaoExpirada("admin", "lixo", agora)).toBe(false);
  });
});
