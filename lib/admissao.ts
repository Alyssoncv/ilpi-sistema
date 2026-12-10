/** Ficha de admissão: anamnese no formato do modelo da ILPI (01 - Ficha Cadastral / Anamnese). */

export type Pergunta =
  | { id: string; tipo: "sn"; texto: string; detalhe?: string }
  | { id: string; tipo: "escolha"; texto: string; opcoes: [string, string][] }
  | { id: string; tipo: "multipla"; texto: string; opcoes: [string, string][] }
  | { id: string; tipo: "texto"; texto: string };

export interface Secao {
  titulo: string;
  perguntas: Pergunta[];
}

export const ANAMNESE: Secao[] = [
  {
    titulo: "Geral",
    perguntas: [
      { id: "covid", tipo: "sn", texto: "Já teve covid-19?", detalhe: "Há quanto tempo?" },
      { id: "vacinas_em_dia", tipo: "sn", texto: "Tomou todas as doses de vacina até hoje?" },
      { id: "deambula", tipo: "sn", texto: "Deambula?", detalhe: "Se não, qual equipamento de auxílio?" },
      { id: "quedas", tipo: "sn", texto: "Tem histórico de quedas?", detalhe: "Quando e como" },
      { id: "fraturas", tipo: "sn", texto: "Já sofreu fraturas?", detalhe: "Onde?" },
      { id: "alcoolismo", tipo: "sn", texto: "Histórico de alcoolismo?" },
      { id: "fuma", tipo: "sn", texto: "Fuma?" },
      { id: "respiratoria", tipo: "sn", texto: "Tem doença respiratória?", detalhe: "Qual?" },
      { id: "pneumonia", tipo: "sn", texto: "Já teve pneumonia?", detalhe: "Há quanto tempo?" },
      { id: "infarto", tipo: "sn", texto: "Já sofreu infarto?", detalhe: "Há quanto tempo?" },
      { id: "fralda", tipo: "sn", texto: "Usa fralda?" },
      { id: "itu", tipo: "sn", texto: "Infecção urinária com frequência?" },
      { id: "cadeirante", tipo: "sn", texto: "É cadeirante?", detalhe: "Consegue ficar em pé para a troca?" },
      { id: "escaras", tipo: "sn", texto: "Tem ou já teve escaras (lesão por pressão)?", detalhe: "Onde?" },
      { id: "hematoma", tipo: "sn", texto: "Apresenta algum hematoma?", detalhe: "Onde?" },
      { id: "auditiva", tipo: "sn", texto: "Deficiência auditiva?", detalhe: "Usa aparelho?" },
      { id: "cirurgia", tipo: "sn", texto: "Já fez cirurgia?", detalhe: "Qual e quando?" },
      { id: "oculos", tipo: "sn", texto: "Usa óculos?" },
      { id: "hipertenso", tipo: "sn", texto: "É hipertenso?" },
      { id: "diabetico", tipo: "sn", texto: "É diabético?", detalhe: "Usa medicamento ou insulina?" },
      { id: "tireoide", tipo: "sn", texto: "Doença da tireoide?", detalhe: "Qual medicação?" },
      { id: "cardiaco", tipo: "sn", texto: "Problema cardíaco?", detalhe: "Está sendo acompanhado e medicado?" },
      { id: "exames_pregressos", tipo: "sn", texto: "A família trouxe exames anteriores?", detalhe: "Quais?" },
    ],
  },
  {
    titulo: "Alimentação",
    perguntas: [
      { id: "via_alimentar", tipo: "escolha", texto: "Alimentação por via", opcoes: [["oral", "Oral"], ["sng", "Sonda nasogástrica"], ["gtt", "Sonda gástrica"]] },
      { id: "restricao", tipo: "sn", texto: "Tem restrição alimentar?", detalhe: "Quais?" },
      { id: "come_sozinho", tipo: "sn", texto: "Consegue se alimentar sozinho?" },
      { id: "consistencia", tipo: "escolha", texto: "Consistência da alimentação", opcoes: [["normal", "Normal"], ["amassada", "Amassada"], ["pastosa", "Pastosa"]] },
      { id: "engasgos", tipo: "sn", texto: "Engasgos ou episódios de afogamento?", detalhe: "Com que frequência?" },
      { id: "suplemento", tipo: "sn", texto: "Usa suplemento?", detalhe: "Qual?" },
      { id: "protese", tipo: "sn", texto: "Usa prótese dentária?" },
      { id: "constipacao", tipo: "sn", texto: "Constipação?", detalhe: "Usa medicamento? Qual?" },
      { id: "copos_agua", tipo: "texto", texto: "Média de ingestão de água (copos por dia)" },
    ],
  },
  {
    titulo: "Neurológico",
    perguntas: [
      { id: "consciencia", tipo: "escolha", texto: "Nível de consciência", opcoes: [["consciente", "Consciente"], ["nao_orientado", "Não orientado"]] },
      { id: "comunica", tipo: "sn", texto: "Comunica-se bem?" },
      { id: "relata_queixas", tipo: "sn", texto: "Consegue relatar queixas?" },
      { id: "avc", tipo: "sn", texto: "Já sofreu AVC?", detalhe: "Há quanto tempo?" },
      { id: "dorme_bem", tipo: "sn", texto: "Dorme bem à noite?" },
      { id: "agitacao", tipo: "sn", texto: "Tem episódios de agitação?" },
      { id: "agressividade", tipo: "sn", texto: "Apresenta ou já apresentou agressividade?", detalhe: "Em quais situações?" },
      { id: "contencao", tipo: "sn", texto: "Precisa de contenção ou proteção para evitar quedas?" },
      { id: "fuga", tipo: "sn", texto: "Já tentou fugir?" },
      { id: "suicidio", tipo: "sn", texto: "Já tentou suicídio?" },
      { id: "convulsoes", tipo: "sn", texto: "Tem ou já teve convulsões?", detalhe: "Usa medicamento? Qual?" },
      {
        id: "doencas_neuro",
        tipo: "multipla",
        texto: "Diagnósticos",
        opcoes: [["parkinson", "Parkinson"], ["demencia", "Algum tipo de demência"], ["alzheimer", "Alzheimer"], ["depressao", "Depressão"], ["esquizofrenia", "Esquizofrenia"]],
      },
      { id: "sintomas_controlados", tipo: "texto", texto: "Os sintomas estão controlados? Quais remédios?" },
    ],
  },
];

/** Resposta guardada no jsonb: r = valor (sim/nao, opção ou texto), d = detalhe, m = múltipla. */
export interface Resposta {
  r?: string;
  d?: string;
  m?: string[];
}
export type Anamnese = Record<string, Resposta>;

/** Lê o formulário (campos a_<id>, d_<id>) e monta o jsonb, sem guardar respostas vazias. */
export function lerAnamnese(get: (nome: string) => string, getAll: (nome: string) => string[]): Anamnese {
  const saida: Anamnese = {};
  for (const s of ANAMNESE)
    for (const p of s.perguntas) {
      const r: Resposta = {};
      if (p.tipo === "multipla") {
        const validos = new Set(p.opcoes.map(([v]) => v));
        const m = getAll(`a_${p.id}`).filter((v) => validos.has(v));
        if (m.length) r.m = m;
      } else {
        const v = get(`a_${p.id}`).trim();
        if (p.tipo === "sn" && v !== "sim" && v !== "nao") {
          // ignora valor inválido
        } else if (p.tipo === "escolha" && !p.opcoes.some(([o]) => o === v)) {
          // ignora valor inválido
        } else if (v) r.r = v;
        if (p.tipo === "sn" && p.detalhe) {
          const d = get(`d_${p.id}`).trim();
          if (d) r.d = d;
        }
      }
      if (Object.keys(r).length) saida[p.id] = r;
    }
  return saida;
}

/** Texto curto da resposta para a ficha impressa e o PIA. */
export function textoResposta(p: Pergunta, r: Resposta | undefined): string {
  if (!r) return "não informado";
  if (p.tipo === "multipla") {
    const nomes = (r.m ?? []).map((v) => p.opcoes.find(([o]) => o === v)?.[1] ?? v);
    return nomes.length ? nomes.join(", ") : "nenhum";
  }
  if (p.tipo === "escolha") return p.opcoes.find(([o]) => o === r.r)?.[1] ?? "não informado";
  if (p.tipo === "sn") {
    const base = r.r === "sim" ? "Sim" : r.r === "nao" ? "Não" : "não informado";
    return r.d ? `${base}: ${r.d}` : base;
  }
  return r.r || "não informado";
}

export const ESTADO_CIVIL: [string, string][] = [
  ["casado", "Casado(a)"],
  ["solteiro", "Solteiro(a)"],
  ["viuvo", "Viúvo(a)"],
  ["divorciado", "Divorciado(a)"],
  ["outro", "Outro"],
];
export const RENDA: [string, string][] = [
  ["nenhum", "Não recebe benefício"],
  ["aposentadoria", "Aposentadoria"],
  ["pensao", "Pensão"],
  ["bpc", "BPC (benefício assistencial)"],
  ["trabalho", "Atividade remunerada"],
];
export const ADMINISTRA: [string, string][] = [
  ["sozinho", "Sim, sozinho"],
  ["com_auxilio", "Sim, com auxílio"],
  ["nao", "Não"],
];
export const PAGA_POR: [string, string][] = [
  ["proprio", "Pelo próprio idoso"],
  ["familia", "Por familiares"],
  ["governo", "Por órgãos governamentais"],
  ["outros", "Outros"],
  ["nao_pago", "Não é paga"],
];
export const AUXILIO: [string, string][] = [
  ["alimentacao", "Alimentação"],
  ["mobilidade", "Mobilidade"],
  ["higiene", "Higiene"],
  ["outras", "Outras"],
];

export interface AtividadeProposta {
  atividade: string;
  frequencia: string;
  objetivo: string;
}

/** Atividades propostas (PIA): linhas sem nome são descartadas. */
export function lerAtividades(atividades: string[], frequencias: string[], objetivos: string[]): AtividadeProposta[] {
  return atividades
    .map((a, i) => ({ atividade: a.trim(), frequencia: (frequencias[i] ?? "").trim(), objetivo: (objetivos[i] ?? "").trim() }))
    .filter((l) => l.atividade);
}

/** Campos preenchidos da ficha, para mostrar o quanto falta. */
export function progressoFicha(f: Record<string, unknown> | null, familiares: number): { feitos: number; total: number } {
  const chaves = [
    "documento", "estado_civil", "motivo_moradia", "habitos", "preferencias", "escolaridade", "profissao", "religiao",
    "medico_responsavel", "autonomia_cognitiva", "historico", "historico_atual", "relacao_familia_com_idoso", "intervencoes_vinculos",
  ];
  const cheio = (v: unknown) => (Array.isArray(v) ? v.length > 0 : v !== null && v !== undefined && String(v).trim() !== "");
  let feitos = f ? chaves.filter((c) => cheio(f[c])).length : 0;
  let total = chaves.length;
  total += 3; // renda, quem paga, anamnese
  if (f && cheio(f.renda)) feitos++;
  if (f && cheio(f.manutencao_paga_por)) feitos++;
  if (f && f.anamnese && Object.keys(f.anamnese as object).length >= 10) feitos++;
  total += 1;
  if (familiares > 0) feitos++;
  return { feitos, total };
}
