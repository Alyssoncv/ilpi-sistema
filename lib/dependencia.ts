/** Avaliação do grau de dependência (RDC 502/2021, art. 3º, IV), pelo modelo da ILPI. */

export interface OpcaoAbvd {
  valor: string;
  texto: string;
  /** Conta como dependência nesta atividade. */
  depende: boolean;
}
export interface Abvd {
  id: string;
  texto: string;
  opcoes: OpcaoAbvd[];
}

const AUTOCUIDADO: OpcaoAbvd[] = [
  { valor: "independente", texto: "Independente", depende: false },
  { valor: "supervisao", texto: "Precisa de supervisão", depende: true },
  { valor: "auxilio", texto: "Auxílio total", depende: true },
];

export const ABVDS: Abvd[] = [
  { id: "alimentacao", texto: "Alimentação", opcoes: AUTOCUIDADO },
  { id: "banho", texto: "Banho", opcoes: AUTOCUIDADO },
  { id: "vestuario", texto: "Vestuário", opcoes: AUTOCUIDADO },
  { id: "higiene", texto: "Higiene pessoal", opcoes: AUTOCUIDADO },
  { id: "transferencia", texto: "Transferência cama-cadeira", opcoes: AUTOCUIDADO },
  {
    id: "continencia",
    texto: "Continência urinária e intestinal",
    opcoes: [
      { valor: "continente", texto: "Continente", depende: false },
      { valor: "parcial", texto: "Parcial", depende: true },
      { valor: "incontinente", texto: "Incontinente", depende: true },
    ],
  },
  {
    id: "deambulacao",
    texto: "Deambulação",
    opcoes: [
      { valor: "independente", texto: "Independente", depende: false },
      // Bengala ou andador é equipamento de autoajuda: não conta como dependência (Grau I).
      { valor: "equipamento", texto: "Com bengala ou andador", depende: false },
      { valor: "ajuda", texto: "Com ajuda de outra pessoa", depende: true },
      { valor: "cadeira", texto: "Cadeira de rodas", depende: true },
      { valor: "acamado", texto: "Acamado", depende: true },
    ],
  },
];

export type Grau = 1 | 2 | 3;
export const NOMES_GRAU: Record<Grau, string> = {
  1: "Grau I: independente, mesmo com equipamento de autoajuda",
  2: "Grau II: dependência em até 3 atividades, sem comprometimento cognitivo ou com alteração controlada",
  3: "Grau III: dependência em todas as atividades ou comprometimento cognitivo",
};
export const GRAU_ROMANO: Record<Grau, string> = { 1: "I", 2: "II", 3: "III" };

/** Atividades em que o residente depende de alguém. */
export function dependencias(respostas: Record<string, string>): string[] {
  return ABVDS.filter((a) => a.opcoes.find((o) => o.valor === respostas[a.id])?.depende).map((a) => a.id);
}

/**
 * Grau sugerido. A RDC fala em "até três atividades" (II) e "todas as atividades ou
 * comprometimento cognitivo" (III); entre 4 e 6 atividades sugerimos III, e o avaliador decide.
 * Devolve null enquanto faltar resposta.
 */
export function sugerirGrau(respostas: Record<string, string>, cognitivo: boolean): Grau | null {
  if (cognitivo) return 3;
  if (ABVDS.some((a) => !a.opcoes.some((o) => o.valor === respostas[a.id]))) return null;
  const n = dependencias(respostas).length;
  if (n === 0) return 1;
  if (n <= 3) return 2;
  return 3;
}

/** Texto da resposta para mostrar e imprimir. */
export function textoResposta(id: string, valor: string | undefined): string {
  return ABVDS.find((a) => a.id === id)?.opcoes.find((o) => o.valor === valor)?.texto ?? "não avaliado";
}
