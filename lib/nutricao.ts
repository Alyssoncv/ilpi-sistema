/** MAN (Mini Avaliação Nutricional / Mini Nutritional Assessment), cálculo e textos. */

export interface Opcao {
  valor: number;
  texto: string;
}
export interface Pergunta {
  id: string;
  letra: string;
  texto: string;
  opcoes: Opcao[];
}

/** Triagem (A a E). O item F (IMC ou panturrilha) é calculado pelas medidas. */
export const TRIAGEM: Pergunta[] = [
  {
    id: "a",
    letra: "A",
    texto: "Nos últimos 3 meses, a ingestão de alimentos diminuiu por perda de apetite, problemas digestivos ou dificuldade para mastigar ou engolir?",
    opcoes: [
      { valor: 0, texto: "Diminuição grave" },
      { valor: 1, texto: "Diminuição moderada" },
      { valor: 2, texto: "Sem diminuição" },
    ],
  },
  {
    id: "b",
    letra: "B",
    texto: "Perda de peso nos últimos 3 meses",
    opcoes: [
      { valor: 0, texto: "Mais de 3 kg" },
      { valor: 1, texto: "Não sabe informar" },
      { valor: 2, texto: "Entre 1 e 3 kg" },
      { valor: 3, texto: "Sem perda de peso" },
    ],
  },
  {
    id: "c",
    letra: "C",
    texto: "Mobilidade",
    opcoes: [
      { valor: 0, texto: "Restrito à cama ou cadeira" },
      { valor: 1, texto: "Sai da cama ou cadeira, mas não sai de casa" },
      { valor: 2, texto: "Sai de casa normalmente" },
    ],
  },
  {
    id: "d",
    letra: "D",
    texto: "Passou por estresse psicológico ou doença aguda nos últimos 3 meses?",
    opcoes: [
      { valor: 0, texto: "Sim" },
      { valor: 2, texto: "Não" },
    ],
  },
  {
    id: "e",
    letra: "E",
    texto: "Problemas neuropsicológicos",
    opcoes: [
      { valor: 0, texto: "Demência ou depressão grave" },
      { valor: 1, texto: "Demência leve" },
      { valor: 2, texto: "Sem problemas psicológicos" },
    ],
  },
];

/** Avaliação global (G a P). Q e R são calculados pelas circunferências. */
export const GLOBAL: Pergunta[] = [
  {
    id: "g",
    letra: "G",
    texto: "Vive na própria casa (não em instituição ou hospital)?",
    opcoes: [
      { valor: 0, texto: "Não" },
      { valor: 1, texto: "Sim" },
    ],
  },
  {
    id: "h",
    letra: "H",
    texto: "Usa mais de 3 medicamentos por dia?",
    opcoes: [
      { valor: 0, texto: "Sim" },
      { valor: 1, texto: "Não" },
    ],
  },
  {
    id: "i",
    letra: "I",
    texto: "Tem lesões de pele ou escaras?",
    opcoes: [
      { valor: 0, texto: "Sim" },
      { valor: 1, texto: "Não" },
    ],
  },
  {
    id: "j",
    letra: "J",
    texto: "Quantas refeições completas faz por dia?",
    opcoes: [
      { valor: 0, texto: "Uma" },
      { valor: 1, texto: "Duas" },
      { valor: 2, texto: "Três" },
    ],
  },
  {
    id: "k",
    letra: "K",
    texto:
      "Consumo de proteína: pelo menos uma porção de leite ou derivados por dia; duas ou mais porções de leguminosas ou ovos por semana; carne, peixe ou aves todos os dias",
    opcoes: [
      { valor: 0, texto: "Nenhum ou 1 \"sim\"" },
      { valor: 0.5, texto: "2 \"sim\"" },
      { valor: 1, texto: "3 \"sim\"" },
    ],
  },
  {
    id: "l",
    letra: "L",
    texto: "Come duas ou mais porções de frutas ou verduras por dia?",
    opcoes: [
      { valor: 0, texto: "Não" },
      { valor: 1, texto: "Sim" },
    ],
  },
  {
    id: "m",
    letra: "M",
    texto: "Quantos copos de líquido (água, suco, café, chá, leite) toma por dia?",
    opcoes: [
      { valor: 0, texto: "Menos de 3 copos" },
      { valor: 0.5, texto: "3 a 5 copos" },
      { valor: 1, texto: "Mais de 5 copos" },
    ],
  },
  {
    id: "n",
    letra: "N",
    texto: "Modo de se alimentar",
    opcoes: [
      { valor: 0, texto: "Não consegue comer sem ajuda" },
      { valor: 1, texto: "Come sozinho com dificuldade" },
      { valor: 2, texto: "Come sozinho sem dificuldade" },
    ],
  },
  {
    id: "o",
    letra: "O",
    texto: "O idoso acha que tem algum problema nutricional?",
    opcoes: [
      { valor: 0, texto: "Acha que está desnutrido" },
      { valor: 1, texto: "Não sabe dizer" },
      { valor: 2, texto: "Acha que não tem problema" },
    ],
  },
  {
    id: "p",
    letra: "P",
    texto: "Comparado a outras pessoas da mesma idade, como considera a própria saúde?",
    opcoes: [
      { valor: 0, texto: "Pior" },
      { valor: 0.5, texto: "Não sabe" },
      { valor: 1, texto: "Igual" },
      { valor: 2, texto: "Melhor" },
    ],
  },
];

export type Classificacao = "normal" | "risco" | "desnutricao";

export const NOMES_CLASSIFICACAO: Record<Classificacao, string> = {
  normal: "Estado nutricional normal",
  risco: "Risco de desnutrição",
  desnutricao: "Desnutrição",
};

export const CORES_CLASSIFICACAO: Record<Classificacao, string> = {
  normal: "bg-emerald-50 text-emerald-900",
  risco: "bg-amber-50 text-amber-900",
  desnutricao: "bg-rose-50 text-rose-800",
};

export interface EntradaMan {
  respostas: Record<string, number | undefined>;
  pesoKg?: number | null;
  alturaM?: number | null;
  circBracoCm?: number | null;
  circPanturrilhaCm?: number | null;
}

export interface ResultadoMan {
  imc: number | null;
  /** Pontos de F (IMC ou, sem IMC, panturrilha). */
  f: number;
  q: number | null;
  r: number | null;
  triagem: number;
  total: number | null;
  classificacao: Classificacao;
}

export function calcularImc(pesoKg?: number | null, alturaM?: number | null): number | null {
  if (!pesoKg || !alturaM) return null;
  return Math.round((pesoKg / (alturaM * alturaM)) * 10) / 10;
}

/**
 * Calcula a MAN. Devolve erro (texto) se faltar resposta.
 * Só a triagem: 12 a 14 normal, 8 a 11 risco, 0 a 7 desnutrição (escala de 14 pontos).
 * Completa: 24 a 30 normal, 17 a 23,5 risco, menos de 17 desnutrição (escala de 30 pontos).
 */
export function calcularMan(e: EntradaMan, completa: boolean): ResultadoMan | string {
  for (const p of TRIAGEM) if (e.respostas[p.id] === undefined) return `Responda a pergunta ${p.letra}.`;
  const imc = calcularImc(e.pesoKg, e.alturaM);
  let f: number;
  if (imc !== null) f = imc < 19 ? 0 : imc < 21 ? 1 : imc < 23 ? 2 : 3;
  else if (e.circPanturrilhaCm) f = e.circPanturrilhaCm < 31 ? 0 : 3;
  else return "Informe peso e altura (para o IMC) ou a circunferência da panturrilha.";
  const triagem = TRIAGEM.reduce((s, p) => s + (e.respostas[p.id] ?? 0), 0) + f;

  if (!completa) {
    return { imc, f, q: null, r: null, triagem, total: null, classificacao: triagem >= 12 ? "normal" : triagem >= 8 ? "risco" : "desnutricao" };
  }
  for (const p of GLOBAL) if (e.respostas[p.id] === undefined) return `Responda a pergunta ${p.letra}.`;
  if (!e.circBracoCm) return "Informe a circunferência do braço (Q).";
  if (!e.circPanturrilhaCm) return "Informe a circunferência da panturrilha (R).";
  // Na avaliação completa, F usa sempre o IMC.
  if (imc === null) return "Na avaliação completa, informe peso e altura.";
  const q = e.circBracoCm < 21 ? 0 : e.circBracoCm <= 22 ? 0.5 : 1;
  const r = e.circPanturrilhaCm < 31 ? 0 : 1;
  const total = triagem + GLOBAL.reduce((s, p) => s + (e.respostas[p.id] ?? 0), 0) + q + r;
  return { imc, f, q, r, triagem, total, classificacao: total >= 24 ? "normal" : total >= 17 ? "risco" : "desnutricao" };
}

/** Data da próxima MAN: 2 meses depois da última (AAAA-MM-DD). */
export function proximaMan(ultima: string): string {
  const d = new Date(`${ultima}T12:00:00Z`);
  const dia = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 2);
  const ultimoDia = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(dia, ultimoDia));
  return d.toISOString().slice(0, 10);
}

export function pontos(n: number | null): string {
  return n === null ? "" : String(n).replace(".", ",");
}

/** Lê horários "8, 15:00; 20h" -> ["08:00","15:00","20:00"]; null se algum for inválido. */
export function lerHorarios(valor: string): string[] | null {
  const lista = valor
    .split(/[,;\s]+/)
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => (/^\d{1,2}h?$/.test(h) ? `${h.replace("h", "")}:00` : h.replace("h", ":")));
  if (!lista.length || !lista.every((h) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(h))) return null;
  return [...new Set(lista.map((h) => h.padStart(5, "0")))].sort();
}
