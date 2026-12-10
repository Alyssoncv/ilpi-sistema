/** Indicadores da RDC ANVISA 502/2021 (Anexo) e eventos sentinela (art. 55). */

export type CampoIndicador =
  | "obitos"
  | "diarreia"
  | "escabiose"
  | "desidratacao"
  | "lesao_pressao"
  | "desnutricao"
  | "quedas_lesao"
  | "tentativas_suicidio";

export const INDICADORES: { campo: CampoIndicador; nome: string; formula: string; origem: string }[] = [
  { campo: "obitos", nome: "Óbitos (mortalidade)", formula: "óbitos de residentes no mês", origem: "Saída do residente (óbito)" },
  { campo: "diarreia", nome: "Doença diarreica aguda", formula: "residentes com diarreia aguda no mês", origem: "Intercorrência “Diarreia”" },
  { campo: "escabiose", nome: "Escabiose", formula: "residentes com escabiose no mês", origem: "Intercorrência “Escabiose”" },
  { campo: "desidratacao", nome: "Desidratação", formula: "residentes com desidratação no mês", origem: "Intercorrência “Desidratação”" },
  { campo: "lesao_pressao", nome: "Lesão por pressão", formula: "residentes com lesão por pressão no mês", origem: "Intercorrência “Lesão por pressão”" },
  { campo: "desnutricao", nome: "Desnutrição", formula: "residentes com diagnóstico de desnutrição no mês", origem: "Última MAN = desnutrição" },
  { campo: "quedas_lesao", nome: "Quedas com lesão", formula: "quedas com lesão no mês", origem: "Eventos sentinela" },
  { campo: "tentativas_suicidio", nome: "Tentativas de suicídio", formula: "tentativas de suicídio no mês", origem: "Eventos sentinela" },
];

export type Indicadores = { residentes_dia15: number } & Record<CampoIndicador, number>;

/** Taxa = casos ÷ residentes no dia 15 × 100, com 2 casas (como no formulário da vigilância). */
export function taxa(casos: number, residentesDia15: number): number | null {
  if (!residentesDia15) return null;
  return Math.round((casos / residentesDia15) * 10000) / 100;
}

export function formatarTaxa(t: number | null): string {
  return t === null ? "—" : `${t.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}

/** "2026-11" → "2026-11-01". Devolve null se não for um mês válido. */
export function mesDaUrl(s: string): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(s);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return null;
  return `${m[1]}-${m[2]}-01`;
}

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function nomeMes(mes: string): string {
  const [a, m] = mes.split("-");
  return `${MESES[Number(m) - 1]} de ${a}`;
}

/** Mês anterior ao dia informado (AAAA-MM-DD → AAAA-MM-01). */
export function mesAnterior(dia: string): string {
  const [a, m] = dia.split("-").map(Number);
  return m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, "0")}-01`;
}

/** Prazo em Goiás: lançar no sistema estadual até o dia 10 do mês seguinte (Res. SES-GO 30/2026, art. 23). */
export function prazoEnvio(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return m === 12 ? `${a + 1}-01-10` : `${a}-${String(m + 1).padStart(2, "0")}-10`;
}

export type SituacaoMes = "aberto" | "atrasado" | "fechado" | "enviado";

export function situacaoMes(mes: string, hoje: string, fechado: { enviado_em: string | null } | null): SituacaoMes {
  if (fechado?.enviado_em) return "enviado";
  if (fechado) return "fechado";
  return hoje > prazoEnvio(mes) ? "atrasado" : "aberto";
}

export const NOMES_SITUACAO: Record<SituacaoMes, string> = {
  aberto: "A fechar",
  atrasado: "Atrasado",
  fechado: "Fechado, falta lançar",
  enviado: "Lançado",
};

export const TIPOS_SENTINELA = { queda_lesao: "Queda com lesão", tentativa_suicidio: "Tentativa de suicídio" } as const;
export type TipoSentinela = keyof typeof TIPOS_SENTINELA;

export const ENCAMINHAMENTOS = { nao_houve: "Não houve", samu: "SAMU", remocao: "Remoção para outro serviço" } as const;

export const COMUNICACOES = [
  { chave: "vigilancia", nome: "Vigilância sanitária" },
  { chave: "familia", nome: "Família / responsável" },
  { chave: "medico", nome: "Médico" },
] as const;

export type Comunicacao = { quando?: string; meio?: string; quem?: string };

/** O evento sentinela está completo para a notificação (FORM-02)? Lista o que falta. */
export function faltasSentinela(e: {
  local: string | null;
  descricao: string | null;
  conduta: string | null;
  encaminhamento: string | null;
  comunicacoes: Record<string, Comunicacao> | null;
}): string[] {
  const f: string[] = [];
  if (!e.local?.trim()) f.push("local");
  if (!e.descricao?.trim()) f.push("descrição");
  if (!e.conduta?.trim()) f.push("conduta");
  if (!e.encaminhamento) f.push("encaminhamento");
  if (!e.comunicacoes?.vigilancia?.quando) f.push("comunicação à vigilância");
  return f;
}

/** Soma do ano para o consolidado (FORM-03). */
export function somaAno(meses: Indicadores[]): Indicadores & { media_residentes: number } {
  const total = { residentes_dia15: 0 } as Indicadores;
  for (const i of INDICADORES) total[i.campo] = 0;
  for (const m of meses) {
    total.residentes_dia15 += m.residentes_dia15;
    for (const i of INDICADORES) total[i.campo] += m[i.campo];
  }
  const media = meses.length ? Math.round(total.residentes_dia15 / meses.length) : 0;
  return { ...total, media_residentes: media };
}
