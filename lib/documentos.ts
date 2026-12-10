/** Documentos da ILPI com validade. Lista dos mais pedidos na fiscalização (vigilância, bombeiros, MP). */

export const TIPOS_DOCUMENTO: { id: string; nome: string; meses: number | null; obrigatorio: boolean }[] = [
  { id: "alvara_sanitario", nome: "Licença sanitária (vigilância)", meses: 12, obrigatorio: true },
  { id: "alvara_funcionamento", nome: "Alvará de funcionamento (prefeitura)", meses: 12, obrigatorio: true },
  { id: "bombeiros", nome: "Certificado do Corpo de Bombeiros (CERCON)", meses: 12, obrigatorio: true },
  { id: "conselho_idoso", nome: "Inscrição no Conselho Municipal do Idoso", meses: null, obrigatorio: true },
  { id: "cnes", nome: "CNES", meses: null, obrigatorio: false },
  { id: "cnpj", nome: "Cartão CNPJ e contrato social ou estatuto", meses: null, obrigatorio: true },
  { id: "rt", nome: "Responsável técnico: registro no conselho (CRT)", meses: 12, obrigatorio: true },
  { id: "remocao", nome: "Contrato do serviço de remoção (art. 43)", meses: 12, obrigatorio: true },
  { id: "dedetizacao", nome: "Controle de pragas (dedetização)", meses: 6, obrigatorio: true },
  { id: "caixa_dagua", nome: "Limpeza da caixa d'água", meses: 6, obrigatorio: true },
  { id: "potabilidade", nome: "Análise de potabilidade da água", meses: 6, obrigatorio: false },
  { id: "extintores", nome: "Recarga e manutenção dos extintores", meses: 12, obrigatorio: true },
  { id: "pgrss", nome: "PGRSS (plano de resíduos de saúde)", meses: 12, obrigatorio: true },
  { id: "residuos", nome: "Contrato de coleta de resíduos de saúde", meses: 12, obrigatorio: true },
  { id: "pmoc", nome: "PMOC (ar-condicionado)", meses: 12, obrigatorio: false },
  { id: "sst", nome: "PGR e PCMSO (saúde e segurança do trabalho)", meses: 12, obrigatorio: false },
  { id: "seguro", nome: "Seguro do imóvel", meses: 12, obrigatorio: false },
  { id: "equipe", nome: "Documento de funcionário (ASO, curso, registro)", meses: null, obrigatorio: false },
  { id: "outro", nome: "Outro", meses: null, obrigatorio: false },
];

export const nomeTipo = (id: string) => TIPOS_DOCUMENTO.find((t) => t.id === id)?.nome ?? id;

export type Situacao = "vencido" | "vencendo" | "em_dia" | "sem_validade";

export const NOMES_SITUACAO: Record<Situacao, string> = {
  vencido: "Vencido",
  vencendo: "Vence em até 30 dias",
  em_dia: "Em dia",
  sem_validade: "Sem validade",
};

export const COR_SITUACAO: Record<Situacao, string> = {
  vencido: "bg-rose-100 text-rose-800",
  vencendo: "bg-amber-100 text-amber-900",
  em_dia: "bg-teal-100 text-teal-800",
  sem_validade: "bg-slate-100 text-slate-700",
};

export function diasAte(dia: string, hoje: string): number {
  return Math.round((new Date(`${dia}T12:00:00Z`).getTime() - new Date(`${hoje}T12:00:00Z`).getTime()) / 86400000);
}

export function situacaoDocumento(validade: string | null, hoje: string): Situacao {
  if (!validade) return "sem_validade";
  if (validade < hoje) return "vencido";
  return diasAte(validade, hoje) <= 30 ? "vencendo" : "em_dia";
}

/** Validade sugerida a partir da emissão e do tipo (ex.: dedetização = 6 meses). */
export function validadeSugerida(tipo: string, emitido: string): string | null {
  const meses = TIPOS_DOCUMENTO.find((t) => t.id === tipo)?.meses;
  if (!meses || !/^\d{4}-\d{2}-\d{2}$/.test(emitido)) return null;
  const [a, m, d] = emitido.split("-").map(Number);
  const total = m - 1 + meses;
  const ano = a + Math.floor(total / 12);
  const mes = (total % 12) + 1;
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(d, ultimo)).padStart(2, "0")}`;
}

/** Ordem da lista: vencidos, depois os que vencem antes, sem validade por último. */
export function ordenar<T extends { validade: string | null; nome: string }>(xs: T[]): T[] {
  return [...xs].sort((a, b) => {
    if (a.validade && b.validade) return a.validade.localeCompare(b.validade);
    if (a.validade) return -1;
    if (b.validade) return 1;
    return a.nome.localeCompare(b.nome);
  });
}
