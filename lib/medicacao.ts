import { horaLocal } from "./tarefas";

export type ResultadoDose = "dado" | "recusado" | "nao_dado";
export type Controle = "nenhum" | "branca" | "azul" | "amarela";
export type StatusPrescricao = "aguardando" | "ativa" | "suspensa" | "recusada";

/** Uma dose prevista no dia (vem da função doses_do_dia do banco). */
export interface Dose {
  prescricao_id: string;
  residente_id: string;
  residente_nome: string;
  quarto: string | null;
  medicamento: string;
  apresentacao: string | null;
  dose: string;
  via: string;
  instrucoes: string | null;
  controle: Controle;
  previsto_em: string;
  administracao_id: string | null;
  resultado: ResultadoDose | null;
  motivo: string | null;
  administrado_em: string | null;
  registrado_por_nome: string | null;
}

export type SituacaoDose = "feita" | "atrasada" | "agora" | "proxima";

/** Janela para dar o remédio: 1 hora antes até 1 hora depois do horário. */
export const JANELA_MIN = 60;

export function chaveDose(d: Pick<Dose, "prescricao_id" | "previsto_em">): string {
  return `${d.prescricao_id}|${new Date(d.previsto_em).toISOString()}`;
}

export function situacaoDose(d: Pick<Dose, "previsto_em" | "resultado">, agora: Date): SituacaoDose {
  if (d.resultado) return "feita";
  const diff = (agora.getTime() - new Date(d.previsto_em).getTime()) / 60_000;
  if (diff > JANELA_MIN) return "atrasada";
  if (diff >= -JANELA_MIN) return "agora";
  return "proxima";
}

/** Agrupa por horário (ex.: "08:00"), na ordem do dia. */
export function agruparPorHorario<T extends Pick<Dose, "previsto_em">>(doses: T[]): { horario: string; quando: string; doses: T[] }[] {
  const grupos = new Map<string, { horario: string; quando: string; doses: T[] }>();
  for (const d of [...doses].sort((a, b) => a.previsto_em.localeCompare(b.previsto_em))) {
    const chave = new Date(d.previsto_em).toISOString();
    const g = grupos.get(chave) ?? { horario: horaLocal(d.previsto_em), quando: chave, doses: [] };
    g.doses.push(d);
    grupos.set(chave, g);
  }
  return [...grupos.values()];
}

/** Turno da passagem de plantão: diurno das 07h às 19h, noturno das 19h às 07h. */
export function turnoDoHorario(iso: string): "diurno" | "noturno" {
  const hora = Number(horaLocal(iso).slice(0, 2));
  return hora >= 7 && hora < 19 ? "diurno" : "noturno";
}

export function validarDose(resultado: ResultadoDose, motivo: string, seNecessario: boolean): string | null {
  if (resultado !== "dado" && !motivo.trim()) return "Informe o motivo.";
  if (seNecessario && resultado === "dado" && !motivo.trim()) return "Informe por que foi dado (ex.: dor, febre 38,2).";
  return null;
}

/** "08:00, 14:00" -> ["08:00", "14:00"]; aceita "8", "8h", "08h30". Devolve null se algum for inválido. */
export function lerHorarios(texto: string): string[] | null {
  const partes = texto.split(/[,;\s]+/).map((p) => p.trim()).filter(Boolean);
  const saida: string[] = [];
  for (const p of partes) {
    const m = p.match(/^(\d{1,2})(?:[:hH](\d{2})?)?$/);
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2] ?? 0);
    if (h > 23 || min > 59) return null;
    saida.push(`${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`);
  }
  return [...new Set(saida)].sort();
}

export const NOMES_RESULTADO: Record<ResultadoDose, string> = {
  dado: "Dado",
  recusado: "Recusou",
  nao_dado: "Não dado",
};

export const NOMES_CONTROLE: Record<Controle, string> = {
  nenhum: "Comum",
  branca: "Controlado (receita branca)",
  azul: "Controlado (receita azul)",
  amarela: "Controlado (receita amarela)",
};

export const NOMES_STATUS_PRESCRICAO: Record<StatusPrescricao, string> = {
  aguardando: "Aguardando aprovação",
  ativa: "Ativa",
  suspensa: "Suspensa",
  recusada: "Recusada",
};

export const VIAS = ["oral", "sublingual", "gotas (oral)", "inalatória", "tópica", "ocular", "nasal", "subcutânea", "intramuscular", "retal", "sonda"];
