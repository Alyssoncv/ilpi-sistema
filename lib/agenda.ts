import { FUSO } from "./tarefas";

export interface ConfigAgenda {
  visita_inicio: string; // "09:00:00"
  visita_fim: string;
  visita_duracao_min: number;
  visita_intervalo_min: number;
  visita_max_simultaneas: number;
  visita_dias: number[];
  area_preparo_visita_id: string | null;
  area_consultas_id: string | null;
}

export interface Horario {
  hora: string; // "09:30"
  inicio: string; // ISO
  ocupadas: number;
  livre: boolean;
}

/** "2026-12-12" + "14:30" no fuso de São Paulo -> ISO (UTC). */
export function localParaIso(dia: string, hora: string): string {
  return new Date(`${dia}T${hora.slice(0, 5)}:00-03:00`).toISOString();
}

/** Valor de <input type="datetime-local"> (horário de Brasília) -> ISO. */
export function campoDataHoraParaIso(valor: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(valor)) return null;
  return localParaIso(valor.slice(0, 10), valor.slice(11, 16));
}

/** ISO -> valor para <input type="datetime-local"> em horário de Brasília. */
export function isoParaCampoDataHora(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() - 3 * 60 * 60_000);
  return d.toISOString().slice(0, 16);
}

function minutos(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
}
function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

export function diaDaSemana(dia: string): number {
  return new Date(`${dia}T12:00:00-03:00`).getUTCDay();
}

/**
 * Horários de início possíveis num dia, com quantas visitas já ocupam cada um.
 * Um horário está livre se, durante toda a duração padrão, o número de visitas
 * simultâneas fica abaixo do máximo.
 */
export function horariosDoDia(
  cfg: ConfigAgenda,
  dia: string,
  visitas: { inicio: string; fim: string; status: string }[],
): Horario[] {
  if (!cfg.visita_dias.includes(diaDaSemana(dia))) return [];
  const ativas = visitas.filter((v) => v.status !== "cancelada" && v.status !== "faltou");
  const lista: Horario[] = [];
  const fim = minutos(cfg.visita_fim);
  for (let m = minutos(cfg.visita_inicio); m + cfg.visita_duracao_min <= fim; m += cfg.visita_intervalo_min) {
    const ini = new Date(localParaIso(dia, hhmm(m))).getTime();
    const ter = ini + cfg.visita_duracao_min * 60_000;
    // Pico de ocupação dentro do intervalo: basta olhar os instantes em que visitas começam.
    const pontos = [ini, ...ativas.map((v) => new Date(v.inicio).getTime()).filter((t) => t > ini && t < ter)];
    let pico = 0;
    for (const p of pontos) {
      const n = ativas.filter((v) => new Date(v.inicio).getTime() <= p && new Date(v.fim).getTime() > p).length;
      pico = Math.max(pico, n);
    }
    lista.push({ hora: hhmm(m), inicio: new Date(ini).toISOString(), ocupadas: pico, livre: pico < cfg.visita_max_simultaneas });
  }
  return lista;
}

/** Texto pronto para colar no WhatsApp com os horários livres do dia. */
export function textoHorariosLivres(dia: string, horarios: Horario[]): string {
  const data = new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(`${dia}T12:00:00-03:00`));
  const livres = horarios.filter((h) => h.livre).map((h) => h.hora);
  if (!livres.length) return `Para ${data} não temos mais horários de visita disponíveis.`;
  return `Horários disponíveis para visita (${data}): ${livres.join(", ")}.`;
}

/** Há conflito se, com a nova visita, o máximo simultâneo for ultrapassado. */
export function excedeLimite(
  cfg: ConfigAgenda,
  nova: { inicio: string; fim: string },
  outras: { inicio: string; fim: string; status: string }[],
): boolean {
  const ini = new Date(nova.inicio).getTime();
  const ter = new Date(nova.fim).getTime();
  const ativas = outras.filter((v) => v.status !== "cancelada" && v.status !== "faltou");
  const pontos = [ini, ...ativas.map((v) => new Date(v.inicio).getTime()).filter((t) => t > ini && t < ter)];
  return pontos.some(
    (p) =>
      ativas.filter((v) => new Date(v.inicio).getTime() <= p && new Date(v.fim).getTime() > p).length + 1 >
      cfg.visita_max_simultaneas,
  );
}

export const NOMES_STATUS_VISITA: Record<string, string> = {
  agendada: "Agendada",
  realizada: "Realizada",
  cancelada: "Cancelada",
  faltou: "Não compareceu",
};
export const NOMES_TIPO_CONSULTA: Record<string, string> = {
  consulta: "Consulta",
  exame: "Exame",
  dentista: "Dentista",
  fisioterapia: "Fisioterapia",
  outro: "Outro",
};
export const NOMES_STATUS_CONSULTA: Record<string, string> = {
  agendada: "Agendada",
  realizada: "Realizada",
  remarcada: "Remarcada",
  cancelada: "Cancelada",
};
