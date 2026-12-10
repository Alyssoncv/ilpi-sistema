import { describe, expect, it } from "vitest";
import { agruparPorHorario, lerHorarios, situacaoDose, turnoDoHorario, validarDose } from "./medicacao";

describe("medicação", () => {
  const agora = new Date("2026-12-09T12:00:00Z"); // 09:00 em São Paulo
  it("classifica a dose pela janela de 1 hora", () => {
    expect(situacaoDose({ previsto_em: "2026-12-09T11:00:00Z", resultado: null }, agora)).toBe("agora");
    expect(situacaoDose({ previsto_em: "2026-12-09T10:30:00Z", resultado: null }, agora)).toBe("atrasada");
    expect(situacaoDose({ previsto_em: "2026-12-09T15:00:00Z", resultado: null }, agora)).toBe("proxima");
    expect(situacaoDose({ previsto_em: "2026-12-09T10:30:00Z", resultado: "dado" }, agora)).toBe("feita");
  });
  it("agrupa por horário local", () => {
    const g = agruparPorHorario([
      { previsto_em: "2026-12-09T23:00:00Z" },
      { previsto_em: "2026-12-09T11:00:00Z" },
      { previsto_em: "2026-12-09T11:00:00+00:00" },
    ]);
    expect(g.map((x) => [x.horario, x.doses.length])).toEqual([["08:00", 2], ["20:00", 1]]);
  });
  it("turno da passagem às 07h e 19h", () => {
    expect(turnoDoHorario("2026-12-09T10:00:00Z")).toBe("diurno"); // 07:00
    expect(turnoDoHorario("2026-12-09T22:00:00Z")).toBe("noturno"); // 19:00
  });
  it("pede motivo quando não dá ou é se necessário", () => {
    expect(validarDose("dado", "", false)).toBeNull();
    expect(validarDose("recusado", " ", false)).not.toBeNull();
    expect(validarDose("dado", "", true)).not.toBeNull();
  });
  it("lê horários digitados", () => {
    expect(lerHorarios("8, 20h 14:30")).toEqual(["08:00", "14:30", "20:00"]);
    expect(lerHorarios("25:00")).toBeNull();
    expect(lerHorarios("")).toEqual([]);
  });
});
