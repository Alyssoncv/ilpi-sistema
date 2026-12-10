/** Cardápio semanal: leitura do PDF da nutricionista e sugestões de véspera. Sem dependências do servidor. */

export type Refeicao = "cafe" | "colacao" | "almoco" | "lanche" | "jantar" | "ceia";

export const REFEICOES: { id: Refeicao; nome: string; padrao: string }[] = [
  { id: "cafe", nome: "Café da manhã", padrao: "08:00" },
  { id: "colacao", nome: "Colação", padrao: "10:00" },
  { id: "almoco", nome: "Almoço", padrao: "12:00" },
  { id: "lanche", nome: "Lanche da tarde", padrao: "15:00" },
  { id: "jantar", nome: "Jantar", padrao: "18:00" },
  { id: "ceia", nome: "Ceia", padrao: "22:00" },
];
export const NOME_REFEICAO = Object.fromEntries(REFEICOES.map((r) => [r.id, r.nome])) as Record<Refeicao, string>;

export const DIAS_CARDAPIO = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

export interface ItemCardapio {
  /** 0 = segunda ... 6 = domingo */
  dia: number;
  refeicao: Refeicao;
  prato: string;
  pastosa: string;
}

/** Pedaço de texto do PDF com a posição (x da esquerda, y da base, largura). */
export interface TextoPdf {
  str: string;
  x: number;
  y: number;
  w: number;
}

export interface CardapioLido {
  /** Segunda-feira da semana (AAAA-MM-DD), se o título trouxer as datas. */
  semana: string | null;
  itens: ItemCardapio[];
}

function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

const CABECALHOS: [Refeicao, RegExp][] = [
  ["cafe", /^cafe/],
  ["colacao", /^colacao/],
  ["almoco", /^almoco/],
  ["lanche", /^lanche/],
  ["jantar", /^jantar/],
  ["ceia", /^ceia/],
];
const DIAS_RE = [/^segunda/, /^terca/, /^quarta/, /^quinta/, /^sexta/, /^sabado/, /^domingo/];

/** Separa a versão "(boca: ...)" (dieta pastosa) do prato principal. */
export function separarPastosa(texto: string): { prato: string; pastosa: string } {
  const limpo = texto.replace(/\s+/g, " ").trim();
  const m = limpo.match(/\(\s*boca\s*:?\s*([^)]*)\)?\s*\.?/i);
  if (!m) return { prato: limpo.replace(/\s*\.$/, ""), pastosa: "" };
  const prato = (limpo.slice(0, m.index) + " " + limpo.slice(m.index! + m[0].length))
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .trim()
    .replace(/[\s.,;]+$/, "");
  return { prato, pastosa: m[1].replace(/[\s.]+$/, "").trim() };
}

/** Converte "14/12" na data completa, escolhendo o ano mais próximo de hoje. */
export function inferirData(dia: number, mes: number, hoje: Date, ano?: number): string | null {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const anoBase = hoje.getUTCFullYear();
  const candidatos = ano ? [ano < 100 ? 2000 + ano : ano] : [anoBase - 1, anoBase, anoBase + 1];
  let melhor: Date | null = null;
  for (const a of candidatos) {
    const d = new Date(Date.UTC(a, mes - 1, dia));
    if (d.getUTCMonth() !== mes - 1) continue;
    if (!melhor || Math.abs(d.getTime() - hoje.getTime()) < Math.abs(melhor.getTime() - hoje.getTime())) melhor = d;
  }
  return melhor ? melhor.toISOString().slice(0, 10) : null;
}

/** Segunda-feira da semana que contém a data (AAAA-MM-DD). */
export function segundaDaSemana(data: string): string {
  const d = new Date(`${data}T12:00:00Z`);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = segunda
  d.setUTCDate(d.getUTCDate() - dow);
  return d.toISOString().slice(0, 10);
}

export function somarDias(data: string, dias: number): string {
  const d = new Date(`${data}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Procura "14/12 à 20/12" no título e devolve a segunda-feira da semana. */
export function semanaDoTitulo(texto: string, hoje: Date): string | null {
  const m = texto.match(/(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?/);
  if (!m) return null;
  const data = inferirData(Number(m[1]), Number(m[2]), hoje, m[3] ? Number(m[3]) : undefined);
  return data ? segundaDaSemana(data) : null;
}

/**
 * Monta o cardápio a partir dos textos do PDF. Funciona com a tabela feita no Excel:
 * uma coluna por refeição (cabeçalho no topo) e uma linha por dia (nome do dia à esquerda).
 * Cada texto vai para a coluna do cabeçalho mais próximo e para o dia mais próximo na vertical
 * (o Excel centraliza o texto da célula na altura da linha, igual ao nome do dia).
 */
export function extrairCardapio(textos: TextoPdf[], hoje: Date): CardapioLido {
  const validos = textos.filter((t) => t.str.trim());
  const colunas: { ref: Refeicao; cx: number; y: number }[] = [];
  for (const [ref, re] of CABECALHOS) {
    // Cabeçalho: o texto mais alto que bate com o nome da refeição.
    const achado = validos.filter((t) => re.test(normalizar(t.str)) && normalizar(t.str).length < 25).sort((a, b) => b.y - a.y)[0];
    if (achado) colunas.push({ ref, cx: achado.x + achado.w / 2, y: achado.y });
  }
  const linhas: { dia: number; y: number; x: number; w: number }[] = [];
  DIAS_RE.forEach((re, dia) => {
    const achado = validos.filter((t) => re.test(normalizar(t.str)) && normalizar(t.str).length < 16).sort((a, b) => a.x - b.x)[0];
    if (achado) linhas.push({ dia, y: achado.y, x: achado.x, w: achado.w });
  });
  if (colunas.length < 3 || linhas.length < 3) return { semana: null, itens: [] };

  const topoTabela = Math.min(...colunas.map((c) => c.y));
  const fimColunaDias = Math.max(...linhas.map((l) => l.x + l.w));
  const titulo = validos.filter((t) => t.y > topoTabela + 2).map((t) => t.str).join(" ");

  const celulas = new Map<string, TextoPdf[]>();
  for (const t of validos) {
    if (t.y >= topoTabela - 2) continue; // título e cabeçalho
    if (linhas.some((l) => l.x === t.x && l.y === t.y)) continue; // nome do dia
    const cx = t.x + t.w / 2;
    if (cx < fimColunaDias) continue;
    const col = colunas.reduce((a, b) => (Math.abs(b.cx - cx) < Math.abs(a.cx - cx) ? b : a));
    const lin = linhas.reduce((a, b) => (Math.abs(b.y - t.y) < Math.abs(a.y - t.y) ? b : a));
    const chave = `${lin.dia}|${col.ref}`;
    celulas.set(chave, [...(celulas.get(chave) ?? []), t]);
  }

  const itens: ItemCardapio[] = [];
  for (const { dia } of [...linhas].sort((a, b) => a.dia - b.dia)) {
    for (const { ref } of colunas) {
      const partes = (celulas.get(`${dia}|${ref}`) ?? []).sort((a, b) => b.y - a.y || a.x - b.x);
      if (!partes.length) continue;
      const { prato, pastosa } = separarPastosa(partes.map((p) => p.str).join(" "));
      if (prato || pastosa) itens.push({ dia, refeicao: ref, prato, pastosa });
    }
  }
  return { semana: semanaDoTitulo(titulo, hoje), itens };
}

// ---------------------------------------------------------------- Véspera
const CONGELADOS: [RegExp, string][] = [
  [/\b(frango|galinha|galinhada|canja)\b/, "frango"],
  [/\bcarne\s+moida\b|\bkibebe\b/, "carne moída"],
  [/\bpeixe|tilapia|merluza|pescada\b/, "peixe"],
  [/\b(bife|carne de panela|carne cozida|carne assada|isca[s]? de carne|costela|acem|musculo)\b/, "carne"],
  [/\b(linguica|calabresa)\b/, "linguiça"],
  [/\b(porco|suina|lombo|pernil)\b/, "carne de porco"],
];

function lista(itens: string[]): string {
  return itens.length <= 1 ? itens.join("") : `${itens.slice(0, -1).join(", ")} e ${itens[itens.length - 1]}`;
}

/**
 * Sugere a tarefa de véspera de cada dia: descongelar as carnes e deixar o feijão de molho.
 * "dia" da sugestão é o dia anterior ao cardápio (a véspera de segunda é o domingo antes).
 */
export function sugerirVespera(itens: ItemCardapio[]): { dia: number; texto: string }[] {
  const sugestoes: { dia: number; texto: string }[] = [];
  for (let dia = 0; dia < 7; dia++) {
    const doDia = itens.filter((i) => i.dia === dia);
    if (!doDia.length) continue;
    const texto = normalizar(doDia.map((i) => `${i.prato} ${i.pastosa}`).join(" "));
    const carnes = [...new Set(CONGELADOS.filter(([re]) => re.test(texto)).map(([, nome]) => nome))];
    const partes: string[] = [];
    if (carnes.length) partes.push(`Descongelar ${lista(carnes)}`);
    if (/\bfeijao\b/.test(texto)) partes.push("deixar o feijão de molho");
    if (/\bgrao[- ]de[- ]bico\b/.test(texto)) partes.push("deixar o grão-de-bico de molho");
    if (!partes.length) continue;
    const frase = partes.join("; ");
    sugestoes.push({ dia: dia - 1, texto: `${frase.charAt(0).toUpperCase()}${frase.slice(1)} para ${DIAS_CARDAPIO[dia].toLowerCase()}.` });
  }
  return sugestoes;
}

/** Quem pode lançar e publicar o cardápio (as mesmas regras do banco). */
export function podeEditarCardapio(p: { papel: string; nutricionista?: boolean }): boolean {
  return p.papel === "admin" || p.papel === "supervisor" || !!p.nutricionista;
}

/** "2026-12-14" -> "14/12 a 20/12" */
export function nomeSemana(segunda: string): string {
  const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return `${dm(segunda)} a ${dm(somarDias(segunda, 6))}`;
}

/** "2026-12-14" -> "Segunda, 14/12" */
export function nomeDia(data: string): string {
  const dow = (new Date(`${data}T12:00:00Z`).getUTCDay() + 6) % 7;
  return `${DIAS_CARDAPIO[dow]}, ${data.slice(8, 10)}/${data.slice(5, 7)}`;
}
