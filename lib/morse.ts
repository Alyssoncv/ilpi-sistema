/** Escala de Queda de Morse (risco de queda), pelo modelo enviado pela ILPI. */

export interface ItemMorse {
  id: string;
  titulo: string;
  pergunta: string;
  opcoes: { pontos: number; texto: string }[];
}

export const ITENS_MORSE: ItemMorse[] = [
  { id: "historico", titulo: "Histórico de quedas", pergunta: "Caiu nos últimos 3 meses?", opcoes: [{ pontos: 0, texto: "Não" }, { pontos: 25, texto: "Sim" }] },
  { id: "diagnostico", titulo: "Diagnóstico secundário", pergunta: "Tem mais de um diagnóstico médico?", opcoes: [{ pontos: 0, texto: "Não" }, { pontos: 15, texto: "Sim" }] },
  {
    id: "auxilio",
    titulo: "Auxílio na deambulação",
    pergunta: "Qual apoio usa para caminhar?",
    opcoes: [
      { pontos: 0, texto: "Nenhum, acamado ou ajuda de profissional" },
      { pontos: 15, texto: "Muletas, bengala ou andador" },
      { pontos: 30, texto: "Apoia-se nos móveis ou na parede" },
    ],
  },
  { id: "acesso", titulo: "Terapia endovenosa", pergunta: "Usa acesso venoso contínuo ou salinizado?", opcoes: [{ pontos: 0, texto: "Não" }, { pontos: 20, texto: "Sim" }] },
  {
    id: "marcha",
    titulo: "Marcha",
    pergunta: "Firmeza e equilíbrio ao caminhar",
    opcoes: [
      { pontos: 0, texto: "Normal, imóvel ou cadeira de rodas" },
      { pontos: 10, texto: "Fraca (passos curtos, arrasta os pés)" },
      { pontos: 20, texto: "Comprometida, cambaleante" },
    ],
  },
  {
    id: "mental",
    titulo: "Estado mental",
    pergunta: "Conhece as próprias limitações?",
    opcoes: [
      { pontos: 0, texto: "Orientado, sabe os limites" },
      { pontos: 15, texto: "Superestima ou esquece os limites" },
    ],
  },
];

export type Risco = "baixo" | "moderado" | "alto";
export const NOMES_RISCO: Record<Risco, string> = { baixo: "Risco baixo", moderado: "Risco moderado", alto: "Risco alto" };
export const FAIXAS_RISCO = "Baixo 0 a 24 · Moderado 25 a 44 · Alto 45 ou mais";
export const MOTIVOS_MORSE: [string, string][] = [
  ["admissao", "Admissão"],
  ["rotina", "Reavaliação de 30 dias"],
  ["apos_queda", "Depois de uma queda"],
];
export const DIAS_REAVALIACAO = 30;

export function riscoMorse(pontos: number): Risco {
  return pontos >= 45 ? "alto" : pontos >= 25 ? "moderado" : "baixo";
}

/** Soma os pontos; null se faltar item ou vier valor que não existe na escala. */
export function calcularMorse(respostas: Record<string, number>): { pontos: number; risco: Risco } | null {
  let pontos = 0;
  for (const i of ITENS_MORSE) {
    const v = respostas[i.id];
    if (!i.opcoes.some((o) => o.pontos === v)) return null;
    pontos += v;
  }
  return { pontos, risco: riscoMorse(pontos) };
}

/** Data da próxima reavaliação (AAAA-MM-DD). */
export function proximaMorse(avaliadoEm: string): string {
  const d = new Date(`${avaliadoEm}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + DIAS_REAVALIACAO);
  return d.toISOString().slice(0, 10);
}
