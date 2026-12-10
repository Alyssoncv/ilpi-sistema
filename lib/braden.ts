/** Escala de Braden (risco de lesão por pressão). Quanto menor a soma, maior o risco. */

export interface ItemBraden {
  id: string;
  titulo: string;
  opcoes: { pontos: number; texto: string }[];
}

export const ITENS_BRADEN: ItemBraden[] = [
  {
    id: "percepcao",
    titulo: "Percepção sensorial (sente e reage ao desconforto)",
    opcoes: [
      { pontos: 1, texto: "Totalmente limitada" },
      { pontos: 2, texto: "Muito limitada" },
      { pontos: 3, texto: "Levemente limitada" },
      { pontos: 4, texto: "Nenhuma limitação" },
    ],
  },
  {
    id: "umidade",
    titulo: "Umidade (pele exposta a suor, urina ou fezes)",
    opcoes: [
      { pontos: 1, texto: "Constantemente úmida" },
      { pontos: 2, texto: "Muito úmida" },
      { pontos: 3, texto: "Ocasionalmente úmida" },
      { pontos: 4, texto: "Raramente úmida" },
    ],
  },
  {
    id: "atividade",
    titulo: "Atividade física",
    opcoes: [
      { pontos: 1, texto: "Acamado" },
      { pontos: 2, texto: "Restrito à cadeira" },
      { pontos: 3, texto: "Caminha ocasionalmente" },
      { pontos: 4, texto: "Caminha com frequência" },
    ],
  },
  {
    id: "mobilidade",
    titulo: "Mobilidade (muda a posição do corpo)",
    opcoes: [
      { pontos: 1, texto: "Totalmente imóvel" },
      { pontos: 2, texto: "Muito limitada" },
      { pontos: 3, texto: "Levemente limitada" },
      { pontos: 4, texto: "Nenhuma limitação" },
    ],
  },
  {
    id: "nutricao",
    titulo: "Nutrição (padrão habitual de alimentação)",
    opcoes: [
      { pontos: 1, texto: "Muito pobre" },
      { pontos: 2, texto: "Provavelmente inadequada" },
      { pontos: 3, texto: "Adequada" },
      { pontos: 4, texto: "Excelente" },
    ],
  },
  {
    id: "friccao",
    titulo: "Fricção e cisalhamento (pele arrasta no lençol ou cadeira)",
    opcoes: [
      { pontos: 1, texto: "Problema" },
      { pontos: 2, texto: "Problema em potencial" },
      { pontos: 3, texto: "Nenhum problema aparente" },
    ],
  },
];

export type RiscoBraden = "sem_risco" | "baixo" | "moderado" | "alto" | "muito_alto";
export const NOMES_RISCO_BRADEN: Record<RiscoBraden, string> = {
  sem_risco: "Sem risco",
  baixo: "Risco baixo",
  moderado: "Risco moderado",
  alto: "Risco alto",
  muito_alto: "Risco muito alto",
};
export const FAIXAS_BRADEN = "Muito alto até 9 · Alto 10 a 12 · Moderado 13 a 14 · Baixo 15 a 18 · Sem risco 19 a 23";
export const MOTIVOS_BRADEN: [string, string][] = [
  ["admissao", "Admissão"],
  ["rotina", "Reavaliação de rotina"],
  ["mudanca_clinica", "Mudança clínica"],
];

export function riscoBraden(pontos: number): RiscoBraden {
  if (pontos <= 9) return "muito_alto";
  if (pontos <= 12) return "alto";
  if (pontos <= 14) return "moderado";
  if (pontos <= 18) return "baixo";
  return "sem_risco";
}

export function calcularBraden(respostas: Record<string, number>): { pontos: number; risco: RiscoBraden } | null {
  let pontos = 0;
  for (const i of ITENS_BRADEN) {
    const v = respostas[i.id];
    if (!i.opcoes.some((o) => o.pontos === v)) return null;
    pontos += v;
  }
  return { pontos, risco: riscoBraden(pontos) };
}

/**
 * Intervalo de reavaliação (PAIS, POP-04): toda semana para acamado ou cadeirante,
 * a cada 15 dias nos graus II e III, e 30 dias para os demais.
 */
export function diasReavaliacaoBraden(deambulacao: string | undefined, grau: number | null): number {
  if (deambulacao === "acamado" || deambulacao === "cadeira") return 7;
  if (grau === 2 || grau === 3) return 15;
  return 30;
}

export function proximaBraden(avaliadoEm: string, dias: number): string {
  const d = new Date(`${avaliadoEm}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}
