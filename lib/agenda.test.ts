import { describe, expect, it } from "vitest";
import {
  campoDataHoraParaIso,
  excedeLimite,
  horariosDoDia,
  isoParaCampoDataHora,
  textoHorariosLivres,
  type ConfigAgenda,
} from "./agenda";

const cfg: ConfigAgenda = {
  visita_inicio: "09:00:00",
  visita_fim: "12:00:00",
  visita_duracao_min: 60,
  visita_intervalo_min: 60,
  visita_max_simultaneas: 1,
  visita_dias: [0, 1, 2, 3, 4, 5, 6],
  area_preparo_visita_id: null,
  area_consultas_id: null,
};

describe("horários de visita", () => {
  it("lista horários e marca os ocupados", () => {
    // Visita das 10:00 às 11:00 em Brasília (13:00-14:00 UTC)
    const h = horariosDoDia(cfg, "2026-12-12", [
      { inicio: "2026-12-12T13:00:00Z", fim: "2026-12-12T14:00:00Z", status: "agendada" },
    ]);
    expect(h.map((x) => [x.hora, x.livre])).toEqual([
      ["09:00", true],
      ["10:00", false],
      ["11:00", true],
    ]);
  });
  it("ignora visitas canceladas e respeita dias da semana", () => {
    const h = horariosDoDia(cfg, "2026-12-12", [
      { inicio: "2026-12-12T13:00:00Z", fim: "2026-12-12T14:00:00Z", status: "cancelada" },
    ]);
    expect(h.every((x) => x.livre)).toBe(true);
    expect(horariosDoDia({ ...cfg, visita_dias: [1] }, "2026-12-12", [])).toEqual([]); // sábado
  });
  it("visita que começa no meio do horário também ocupa", () => {
    const h = horariosDoDia(cfg, "2026-12-12", [
      { inicio: "2026-12-12T12:30:00Z", fim: "2026-12-12T13:30:00Z", status: "agendada" }, // 09:30-10:30
    ]);
    expect(h.filter((x) => !x.livre).map((x) => x.hora)).toEqual(["09:00", "10:00"]);
  });
  it("texto para WhatsApp", () => {
    const t = textoHorariosLivres("2026-12-12", horariosDoDia(cfg, "2026-12-12", []));
    expect(t).toContain("09:00, 10:00, 11:00");
    expect(t).toContain("sábado");
  });
  it("detecta excesso de visitas simultâneas", () => {
    const outras = [{ inicio: "2026-12-12T13:00:00Z", fim: "2026-12-12T14:00:00Z", status: "agendada" }];
    expect(excedeLimite(cfg, { inicio: "2026-12-12T13:30:00Z", fim: "2026-12-12T14:30:00Z" }, outras)).toBe(true);
    expect(excedeLimite(cfg, { inicio: "2026-12-12T14:00:00Z", fim: "2026-12-12T15:00:00Z" }, outras)).toBe(false);
  });
});

describe("campos de data e hora", () => {
  it("converte ida e volta no horário de Brasília", () => {
    expect(campoDataHoraParaIso("2026-12-12T14:30")).toBe("2026-12-12T17:30:00.000Z");
    expect(isoParaCampoDataHora("2026-12-12T17:30:00.000Z")).toBe("2026-12-12T14:30");
    expect(campoDataHoraParaIso("")).toBeNull();
  });
});
