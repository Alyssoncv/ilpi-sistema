/**
 * Vacinação dos residentes (modelo "Planilha de Cobertura Vacinal" da ILPI).
 * Esquemas, doses e intervalos mudam: confirmar sempre com a UBS e o calendário do PNI.
 * O sistema só marca "em dia" pela validade usual (gripe: anual; covid: a cada 6 meses para 60+).
 */
export type Vacina = "influenza" | "covid" | "pneumococica" | "dt" | "hepatite_b" | "outra";
export type Situacao = "aplicada" | "recusa" | "contraindicacao";

export const VACINAS: { id: Vacina; nome: string; validadeDias: number | null }[] = [
  { id: "influenza", nome: "Influenza (gripe, anual)", validadeDias: 365 },
  { id: "covid", nome: "Covid-19", validadeDias: 183 },
  { id: "pneumococica", nome: "Pneumocócica", validadeDias: null },
  { id: "dt", nome: "dT / dTpa", validadeDias: 3650 },
  { id: "hepatite_b", nome: "Hepatite B", validadeDias: null },
  { id: "outra", nome: "Outra indicada pela UBS", validadeDias: null },
];
export const NOMES_SITUACAO: Record<Situacao, string> = { aplicada: "Aplicada", recusa: "Recusa", contraindicacao: "Contraindicação" };

export interface RegistroVacina {
  vacina: Vacina;
  situacao: Situacao;
  data: string;
}

export type Status = "em_dia" | "vencida" | "registrada" | "recusa" | "contraindicacao" | "sem_registro";
export const NOMES_STATUS: Record<Status, string> = {
  em_dia: "Em dia",
  vencida: "Vencida",
  registrada: "Registrada",
  recusa: "Recusa",
  contraindicacao: "Contraindicação",
  sem_registro: "Sem registro",
};

function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000);
}

/** Situação de uma vacina pelo registro mais recente. */
export function statusVacina(vacina: Vacina, registros: RegistroVacina[], hoje: string): { status: Status; data: string | null } {
  const doTipo = registros.filter((r) => r.vacina === vacina).sort((a, b) => b.data.localeCompare(a.data));
  const ultimo = doTipo[0];
  if (!ultimo) return { status: "sem_registro", data: null };
  if (ultimo.situacao !== "aplicada") return { status: ultimo.situacao, data: ultimo.data };
  const validade = VACINAS.find((v) => v.id === vacina)?.validadeDias ?? null;
  if (validade === null) return { status: "registrada", data: ultimo.data };
  return { status: diasEntre(ultimo.data, hoje) <= validade ? "em_dia" : "vencida", data: ultimo.data };
}

/** Cobertura (%) da casa: em dia ou registrada, sobre os residentes ativos. Recusa e contraindicação contam como não cobertos. */
export function cobertura(vacina: Vacina, porResidente: RegistroVacina[][], hoje: string): number | null {
  if (!porResidente.length) return null;
  const ok = porResidente.filter((r) => ["em_dia", "registrada"].includes(statusVacina(vacina, r, hoje).status)).length;
  return Math.round((ok / porResidente.length) * 100);
}

export const COR_STATUS: Record<Status, string> = {
  em_dia: "bg-teal-100 text-teal-900",
  registrada: "bg-teal-100 text-teal-900",
  vencida: "bg-rose-100 text-rose-900",
  recusa: "bg-amber-100 text-amber-900",
  contraindicacao: "bg-slate-200 text-slate-800",
  sem_registro: "bg-rose-100 text-rose-900",
};
