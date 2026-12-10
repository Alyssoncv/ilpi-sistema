/** PAIS: Plano de Atenção Integral à Saúde (RDC 502/2021, arts. 36 a 38), no formato do modelo da ILPI. */
import type { Anamnese } from "./admissao";

export type ResidentePais = {
  id: string;
  nome: string;
  data_nascimento: string | null;
  grau_dependencia: number | null;
  diagnosticos: string | null;
  plano_saude: string | null;
  cartao_sus: string | null;
  sexo: string | null;
  curatelado: boolean;
  cuidados_paliativos: boolean;
  anamnese: Anamnese | null;
  medico_responsavel: string | null;
  unidade_saude: string | null;
  hospital_referencia: string | null;
  outros_servicos: string | null;
  /** Extras calculados fora: última MAN e intercorrências recentes. */
  man_desnutricao?: boolean;
  lesao_pressao?: boolean;
  desidratacao?: boolean;
};

const sim = (a: Anamnese | null, id: string) => a?.[id]?.r === "sim";
const tem = (a: Anamnese | null, id: string, v: string) => !!a?.[id]?.m?.includes(v);
const diz = (r: ResidentePais, re: RegExp) => re.test((r.diagnosticos ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase());

/** Condições do modelo (seção 3), com o cuidado previsto padrão e como o sistema identifica cada uma. */
export const CONDICOES: { id: string; nome: string; cuidado: string; detecta: (r: ResidentePais) => boolean }[] = [
  { id: "has", nome: "Hipertensão arterial", cuidado: "Sinais vitais conforme plano individual; POP-02", detecta: (r) => sim(r.anamnese, "hipertenso") || diz(r, /hipertens|\bhas\b/) },
  { id: "dm", nome: "Diabetes", cuidado: "Glicemia conforme prescrição; dieta orientada", detecta: (r) => sim(r.anamnese, "diabetico") || diz(r, /diabet|\bdm\b/) },
  {
    id: "demencia",
    nome: "Demências e comprometimento cognitivo",
    cuidado: "Estimulação cognitiva; POP-15",
    detecta: (r) => tem(r.anamnese, "doencas_neuro", "demencia") || tem(r.anamnese, "doencas_neuro", "alzheimer") || diz(r, /demenc|alzheimer/),
  },
  {
    id: "mental",
    nome: "Depressão e outros transtornos mentais",
    cuidado: "Acompanhamento com a rede de saúde mental; atenção ao risco de suicídio (art. 55)",
    detecta: (r) => tem(r.anamnese, "doencas_neuro", "depressao") || tem(r.anamnese, "doencas_neuro", "esquizofrenia") || diz(r, /depress|esquizof|bipolar|ansiedade/),
  },
  {
    id: "neuro",
    nome: "Sequela de AVC, Parkinson e outras doenças neurológicas",
    cuidado: "Prevenção de quedas e de lesão por pressão",
    detecta: (r) => sim(r.anamnese, "avc") || tem(r.anamnese, "doencas_neuro", "parkinson") || diz(r, /\bavc\b|parkinson|epilep/),
  },
  { id: "osteo", nome: "Osteoporose e fraturas", cuidado: "POP-03", detecta: (r) => sim(r.anamnese, "fraturas") || diz(r, /osteopor|fratura/) },
  { id: "incontinencia", nome: "Incontinência urinária ou fecal", cuidado: "POP-05", detecta: (r) => sim(r.anamnese, "fralda") || diz(r, /incontin/) },
  {
    id: "disfagia",
    nome: "Disfagia",
    cuidado: "Consistência adaptada; POP-06",
    detecta: (r) => sim(r.anamnese, "engasgos") || ["amassada", "pastosa"].includes(r.anamnese?.consistencia?.r ?? "") || diz(r, /disfag/),
  },
  { id: "lpp", nome: "Lesão por pressão", cuidado: "POP-04", detecta: (r) => !!r.lesao_pressao || diz(r, /lesao por pressao|escara|ulcera/) },
  { id: "desnutricao", nome: "Desnutrição ou desidratação", cuidado: "POP-06", detecta: (r) => !!r.man_desnutricao || !!r.desidratacao || diz(r, /desnutri|desidrat/) },
];

export function idadeEm(nascimento: string | null, hoje: string): number | null {
  if (!nascimento) return null;
  const [a, m, d] = nascimento.split("-").map(Number);
  const [ha, hm, hd] = hoje.split("-").map(Number);
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}

/** Perfil dos residentes (seção 2). */
export function perfilResidentes(rs: ResidentePais[], hoje: string) {
  const conta = (f: (r: ResidentePais) => boolean) => rs.filter(f).length;
  const idade = (r: ResidentePais) => idadeEm(r.data_nascimento, hoje);
  return {
    total: rs.length,
    grau: [1, 2, 3].map((g) => conta((r) => r.grau_dependencia === g)),
    semGrau: conta((r) => !r.grau_dependencia),
    sexo: { F: conta((r) => r.sexo === "F"), M: conta((r) => r.sexo === "M"), sem: conta((r) => r.sexo !== "F" && r.sexo !== "M") },
    idades: [conta((r) => (idade(r) ?? -1) >= 60 && (idade(r) ?? 0) < 70), conta((r) => (idade(r) ?? 0) >= 70 && (idade(r) ?? 0) < 80), conta((r) => (idade(r) ?? 0) >= 80)],
    menos60: conta((r) => idade(r) !== null && (idade(r) as number) < 60),
    semIdade: conta((r) => idade(r) === null),
    paliativos: conta((r) => r.cuidados_paliativos),
    curatela: conta((r) => r.curatelado),
  };
}

/** Patologias (seção 3): quantos residentes e o percentual. */
export function patologias(rs: ResidentePais[]) {
  return CONDICOES.map((c) => {
    const n = rs.filter(c.detecta).length;
    return { ...c, n, pct: rs.length ? Math.round((n / rs.length) * 1000) / 10 : 0 };
  });
}

export const NIVEIS_REDE = [
  { nivel: "Atenção primária", servico: "UBS ou equipe de saúde da família de referência" },
  { nivel: "Urgência e emergência", servico: "SAMU 192 e pronto-atendimento de referência" },
  { nivel: "Hospitalar", servico: "Hospital de referência" },
  { nivel: "Remoção (art. 43)", servico: "Serviço de remoção contratado ou pactuado" },
  { nivel: "Saúde mental", servico: "CAPS ou ambulatório de referência" },
  { nivel: "Saúde bucal", servico: "" },
  { nivel: "Reabilitação", servico: "" },
  { nivel: "Especialidades e exames", servico: "" },
  { nivel: "Farmácia", servico: "" },
];

export type LinhaRede = { nivel: string; servico: string; tipo: string; contato: string; como: string };
export type Meta = { meta: string; medida: string; prazo: string; responsavel: string };
export type CriterioAval = { evidencia: string; resultado: string; acao: string };

export const METAS_PADRAO: Meta[] = [
  { meta: "Vacina contra influenza em todos os residentes sem contraindicação ou recusa registrada", medida: "Planilha de cobertura vacinal", prazo: "", responsavel: "" },
  { meta: "Escalas de Morse e Braden em dia para 100% dos residentes", medida: "Planilhas de Morse e Braden", prazo: "", responsavel: "" },
  { meta: "Reduzir a prevalência de úlcera de decúbito", medida: "Planilha de indicadores", prazo: "", responsavel: "" },
  { meta: "Adesão à higienização das mãos acima de 70% (meta interna)", medida: "Planilha de adesão à higienização das mãos", prazo: "", responsavel: "" },
];

export const CRITERIOS = [
  { id: "acesso", nome: "Acesso", pergunta: "Os residentes conseguiram consultas, exames, vacinas e remoção quando precisaram? Quanto tempo esperaram?" },
  { id: "resolubilidade", nome: "Resolubilidade", pergunta: "Os problemas de saúde foram resolvidos ou controlados? Os indicadores melhoraram?" },
  { id: "humanizacao", nome: "Humanização", pergunta: "Residentes e famílias se sentem respeitados e ouvidos? Houve reclamações ou suspeitas de violência?" },
] as const;

/** Monta a rede de saúde a partir do formulário, mantendo os níveis do modelo e as linhas extras preenchidas. */
export function lerRede(get: (n: string) => string, linhas: number): LinhaRede[] {
  const out: LinhaRede[] = [];
  for (let i = 0; i < linhas; i++) {
    const l = { nivel: get(`rede_${i}_nivel`), servico: get(`rede_${i}_servico`), tipo: get(`rede_${i}_tipo`), contato: get(`rede_${i}_contato`), como: get(`rede_${i}_como`) };
    if (l.nivel || l.servico || l.contato) out.push(l);
  }
  return out;
}

export function lerMetas(get: (n: string) => string, linhas: number): Meta[] {
  const out: Meta[] = [];
  for (let i = 0; i < linhas; i++) {
    const m = { meta: get(`meta_${i}_meta`), medida: get(`meta_${i}_medida`), prazo: get(`meta_${i}_prazo`), responsavel: get(`meta_${i}_responsavel`) };
    if (m.meta) out.push(m);
  }
  return out;
}

/** Vigência de 2 anos (art. 36): a partir do início, termina na véspera do mesmo dia 2 anos depois. */
export function fimVigencia(inicio: string): string {
  const d = new Date(`${inicio}T12:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + 2);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Situação do plano: vencido, avaliação anual pendente ou em dia. */
export function situacaoPais(plano: { vigencia_inicio: string; vigencia_fim: string } | null, avaliacoes: number[], hoje: string) {
  if (!plano) return { tom: "vermelho" as const, texto: "Sem PAIS cadastrado" };
  if (hoje > plano.vigencia_fim) return { tom: "vermelho" as const, texto: "PAIS vencido: elabore o novo" };
  const anosCompletos = Number(hoje.slice(0, 4)) - Number(plano.vigencia_inicio.slice(0, 4)) - (hoje.slice(5) < plano.vigencia_inicio.slice(5) ? 1 : 0);
  if (anosCompletos >= 1 && !avaliacoes.includes(Number(plano.vigencia_inicio.slice(0, 4)) + anosCompletos)) {
    return { tom: "amarelo" as const, texto: "Falta a avaliação anual (art. 38)" };
  }
  return { tom: "verde" as const, texto: `Em vigor até ${plano.vigencia_fim.split("-").reverse().join("/")}` };
}
