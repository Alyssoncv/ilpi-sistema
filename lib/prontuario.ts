import { diaLocal, horaLocal } from "./tarefas";

export type TipoSinal = "pa_sistolica" | "pa_diastolica" | "fc" | "spo2" | "temperatura" | "glicemia";
export type Turno = "diurno" | "noturno";

export const SINAIS: { tipo: TipoSinal; nome: string; curto: string; unidade: string; padrao: [number, number] }[] = [
  { tipo: "pa_sistolica", nome: "Pressão (máxima)", curto: "PA máx", unidade: "mmHg", padrao: [90, 160] },
  { tipo: "pa_diastolica", nome: "Pressão (mínima)", curto: "PA mín", unidade: "mmHg", padrao: [50, 100] },
  { tipo: "fc", nome: "Batimentos", curto: "FC", unidade: "bpm", padrao: [50, 110] },
  { tipo: "spo2", nome: "Saturação", curto: "Sat", unidade: "%", padrao: [92, 100] },
  { tipo: "temperatura", nome: "Temperatura", curto: "Temp", unidade: "°C", padrao: [35.5, 37.7] },
  { tipo: "glicemia", nome: "Glicemia", curto: "Glic", unidade: "mg/dL", padrao: [70, 250] },
];

export const CATEGORIAS_INTERCORRENCIA = [
  "Queda",
  "Queda com lesão",
  "Febre",
  "Falta de ar",
  "Dor",
  "Vômito",
  "Diarreia",
  "Desidratação",
  "Escabiose",
  "Recusa alimentar",
  "Agitação / confusão",
  "Lesão de pele",
  "Lesão por pressão",
  "Sangramento",
  "Tentativa de suicídio",
  "Outro",
];

/** "37,8" -> 37.8; vazio -> null; inválido -> NaN. */
export function lerNumero(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (!t) return null;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

export type ValoresSinais = Partial<Record<TipoSinal, number>>;

/** Lê o formulário de sinais; devolve valores ou a mensagem de erro. */
export function validarSinais(campos: Partial<Record<TipoSinal, string>>): { valores: ValoresSinais } | { erro: string } {
  const valores: ValoresSinais = {};
  for (const s of SINAIS) {
    const v = lerNumero(campos[s.tipo] ?? "");
    if (v === null) continue;
    if (Number.isNaN(v)) return { erro: `${s.nome}: valor inválido.` };
    if (s.tipo !== "temperatura" && !Number.isInteger(v)) return { erro: `${s.nome}: use número inteiro.` };
    valores[s.tipo] = v;
  }
  if (Object.keys(valores).length === 0) return { erro: "Preencha pelo menos um sinal." };
  if ((valores.pa_sistolica === undefined) !== (valores.pa_diastolica === undefined))
    return { erro: "Pressão: preencha a máxima e a mínima (ex.: 12 por 8 = 120 e 80)." };
  if (valores.pa_sistolica !== undefined && valores.pa_diastolica !== undefined && valores.pa_sistolica <= valores.pa_diastolica)
    return { erro: "Pressão: a máxima deve ser maior que a mínima." };
  // Pressão escrita como "12 por 8": converte para 120/80.
  if (valores.pa_sistolica !== undefined && valores.pa_sistolica < 30) valores.pa_sistolica *= 10;
  if (valores.pa_diastolica !== undefined && valores.pa_diastolica < 20) valores.pa_diastolica *= 10;
  return { valores };
}

export type Faixas = Partial<Record<TipoSinal, { minimo: number | null; maximo: number | null }>>;

/** Mesma regra do banco: usa a faixa do residente ou a padrão. */
export function foraDaFaixa(valores: ValoresSinais, faixas: Faixas = {}): TipoSinal[] {
  return SINAIS.filter((s) => {
    const v = valores[s.tipo];
    if (v === undefined) return false;
    const f = faixas[s.tipo] ?? { minimo: s.padrao[0], maximo: s.padrao[1] };
    return (f.minimo !== null && v < f.minimo) || (f.maximo !== null && v > f.maximo);
  }).map((s) => s.tipo);
}

/** Início e fim (ISO) do turno: diurno 07h–19h do dia; noturno 19h do dia até 07h do dia seguinte. */
export function janelaTurno(dia: string, turno: Turno): { inicio: string; fim: string } {
  const base = new Date(`${dia}T${turno === "diurno" ? "07" : "19"}:00:00-03:00`);
  return { inicio: base.toISOString(), fim: new Date(base.getTime() + 12 * 3_600_000).toISOString() };
}

/** Qual passagem mostrar agora: a do turno que está acabando ou acabou há pouco. */
export function passagemAtual(agora: Date): { dia: string; turno: Turno } {
  const hora = Number(horaLocal(agora.toISOString()).slice(0, 2));
  const hoje = diaLocal(agora);
  const ontem = diaLocal(new Date(agora.getTime() - 86_400_000));
  if (hora >= 5 && hora < 17) return { dia: ontem, turno: "noturno" }; // passagem das 07h
  if (hora >= 17) return { dia: hoje, turno: "diurno" }; // passagem das 19h
  return { dia: ontem, turno: "diurno" }; // madrugada: a última foi às 19h de ontem
}

export function turnoVizinho(dia: string, turno: Turno, passo: 1 | -1): { dia: string; turno: Turno } {
  const somar = (n: number) => diaLocal(new Date(new Date(`${dia}T12:00:00-03:00`).getTime() + n * 86_400_000));
  if (passo === 1) return turno === "diurno" ? { dia, turno: "noturno" } : { dia: somar(1), turno: "diurno" };
  return turno === "noturno" ? { dia, turno: "diurno" } : { dia: somar(-1), turno: "noturno" };
}

export function nomeTurno(dia: string, turno: Turno): string {
  const d = dia.split("-").reverse().slice(0, 2).join("/");
  return turno === "diurno" ? `Diurno de ${d} (07h às 19h)` : `Noturno de ${d} (19h às 07h)`;
}
