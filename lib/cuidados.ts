/** Registros do dia (alimentação, hidratação, banho, decúbito) e atividades. */
import type { Refeicao } from "./cardapio";

export const ACEITACOES = [0, 25, 50, 75, 100] as const;
export const META_AGUA_PADRAO = 1500;
export const GOLES = [100, 150, 200] as const;

export const POSICOES: [string, string][] = [
  ["DD", "Barriga para cima (DD)"],
  ["DLE", "Lado esquerdo (DLE)"],
  ["DLD", "Lado direito (DLD)"],
  ["DV", "Barriga para baixo (DV)"],
  ["SENT", "Sentado"],
];
export const TIPOS_BANHO: [string, string][] = [
  ["aspersao", "Chuveiro"],
  ["leito", "No leito"],
  ["parcial", "Parcial"],
];
export const TIPOS_ATIVIDADE: [string, string][] = [
  ["fisica", "Física"],
  ["cognitiva", "Cognitiva"],
  ["recreativa", "Recreativa ou cultural"],
  ["religiosa", "Religiosa ou convivência"],
  ["outra", "Outra"],
];
export const ENGAJAMENTO: [string, string][] = [
  ["baixo", "Pouco"],
  ["medio", "Médio"],
  ["alto", "Muito"],
];

export interface Alimentacao {
  refeicao: Refeicao;
  aceitacao: number;
  registrado_em: string;
}

/** Último registro de cada refeição (correção = novo registro). */
export function ultimaPorRefeicao(lista: Alimentacao[]): Partial<Record<Refeicao, number>> {
  const saida: Partial<Record<Refeicao, { v: number; t: string }>> = {};
  for (const a of lista) {
    const atual = saida[a.refeicao];
    if (!atual || a.registrado_em >= atual.t) saida[a.refeicao] = { v: a.aceitacao, t: a.registrado_em };
  }
  return Object.fromEntries(Object.entries(saida).map(([k, x]) => [k, x!.v])) as Partial<Record<Refeicao, number>>;
}

/** Média do dia das refeições registradas (null se nenhuma). */
export function mediaAceitacao(porRefeicao: Partial<Record<Refeicao, number>>): number | null {
  const v = Object.values(porRefeicao).filter((x): x is number => typeof x === "number");
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}

/** Hora da próxima mudança de decúbito; null se não há indicação. */
export function proximoDecubito(ultimo: string | null, horas: number | null, agora: Date): { quando: Date; atrasado: boolean } | null {
  if (!horas) return null;
  if (!ultimo) return { quando: agora, atrasado: true };
  const quando = new Date(new Date(ultimo).getTime() + horas * 3600_000);
  return { quando, atrasado: quando.getTime() <= agora.getTime() };
}

/** Quanto falta para a meta de água (nunca negativo). */
export function faltaAgua(total: number, meta: number): number {
  return Math.max(0, meta - total);
}

/** Hora local (0-23) de um instante em São Paulo. */
export function horaSP(iso: string): number {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hourCycle: "h23" }).format(new Date(iso)));
}

/** Coluna da planilha de hidratação (modelo da ILPI) pelo horário em que bebeu. */
export function momentoAgua(hora: number): Refeicao {
  if (hora < 9 || hora >= 23) return hora >= 23 ? "ceia" : "cafe";
  if (hora < 11) return "colacao";
  if (hora < 14) return "almoco";
  if (hora < 17) return "lanche";
  if (hora < 20) return "jantar";
  return "ceia";
}

/** Coluna de 2 em 2 horas da planilha de decúbito (00h, 02h ... 22h). */
export function faixaDecubito(hora: number): number {
  return Math.floor(hora / 2) * 2;
}

/** Primeiro e último dia (AAAA-MM-DD) de um mês AAAA-MM. */
export function limitesMes(mes: string): { primeiro: string; ultimo: string; inicio: string; fim: string } {
  const [a, m] = mes.split("-").map(Number);
  const ultimoDia = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const primeiro = `${mes}-01`;
  const ultimo = `${mes}-${String(ultimoDia).padStart(2, "0")}`;
  const inicio = new Date(`${primeiro}T00:00:00-03:00`).toISOString();
  const fim = new Date(new Date(`${ultimo}T00:00:00-03:00`).getTime() + 86_400_000).toISOString();
  return { primeiro, ultimo, inicio, fim };
}
