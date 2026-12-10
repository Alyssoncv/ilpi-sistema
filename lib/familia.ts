/** Mensagens prontas para a família, enviadas pelo WhatsApp de quem está no celular (link wa.me). */

export type Contato = { nome: string; parentesco: string | null; telefone: string };

const digitos = (t: string | null | undefined) => (t ?? "").replace(/\D/g, "");
const primeiroNome = (n: string | null | undefined) => (n ?? "").trim().split(/\s+/)[0] ?? "";
/** Como chamar o residente: "Dona Maria Aparecida" vira "Dona Maria"; "Maria Aparecida" vira "Maria". */
export function chamarResidente(n: string): string {
  const p = n.trim().split(/\s+/);
  return /^(dona|seu|sr\.?|sra\.?|d\.)$/i.test(p[0] ?? "") && p[1] ? `${p[0]} ${p[1]}` : (p[0] ?? "");
}

/** Responsável do cadastro + familiares da ficha, sem repetir telefone e só com número válido. */
export function contatosFamilia(
  r: { responsavel_nome: string | null; responsavel_telefone: string | null },
  familiares: { nome: string; parentesco: string | null; telefone: string | null }[],
): Contato[] {
  const vistos = new Set<string>();
  const out: Contato[] = [];
  const add = (nome: string, parentesco: string | null, tel: string | null) => {
    const d = digitos(tel);
    if (d.length < 10 || vistos.has(d)) return;
    vistos.add(d);
    out.push({ nome, parentesco, telefone: tel as string });
  };
  add(r.responsavel_nome ?? "Responsável", "responsável", r.responsavel_telefone);
  for (const f of familiares) add(f.nome, f.parentesco, f.telefone);
  return out;
}

export type DadosResumo = {
  instituicao: string;
  residente: string;
  destinatario: string | null;
  mesNome: string;
  atividades: string[];
  aceitacaoMedia: number | null;
  aguaMediaMl: number | null;
  metaAguaMl: number | null;
  intercorrencias: { categoria: string; dia: string }[];
  vacinas: { nome: string; dia: string }[];
};

const br = (d: string) => d.split("-").reverse().slice(0, 2).join("/");

export function textoResumo(d: DadosResumo): string {
  const nome = chamarResidente(d.residente);
  const l: string[] = [`Olá${d.destinatario ? `, ${primeiroNome(d.destinatario)}` : ""}! Aqui é do ${d.instituicao}.`, `Segue um resumo de ${d.mesNome} de ${nome}:`];
  if (d.atividades.length) {
    const unicas = [...new Set(d.atividades)];
    l.push(`• Participou de ${d.atividades.length} atividade${d.atividades.length > 1 ? "s" : ""}: ${unicas.slice(0, 5).join(", ")}${unicas.length > 5 ? " e outras" : ""}.`);
  }
  if (d.aceitacaoMedia !== null) l.push(`• Alimentação: comeu em média ${d.aceitacaoMedia}% das refeições.`);
  if (d.aguaMediaMl !== null) l.push(`• Água: bebeu em média ${(d.aguaMediaMl / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} litro por dia${d.metaAguaMl ? ` (meta ${(d.metaAguaMl / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} L)` : ""}.`);
  if (d.vacinas.length) l.push(`• Vacinas: ${d.vacinas.map((v) => `${v.nome} em ${br(v.dia)}`).join("; ")}.`);
  if (d.intercorrencias.length) l.push(`• Ocorrências: ${d.intercorrencias.map((i) => `${i.categoria.toLowerCase()} em ${br(i.dia)}`).join("; ")}. Todas foram acompanhadas pela equipe.`);
  else l.push("• Sem ocorrências de saúde no mês.");
  l.push("Qualquer dúvida, estamos à disposição. Um abraço!");
  return l.join("\n");
}

export function textoIntercorrencia(d: {
  instituicao: string;
  residente: string;
  destinatario: string | null;
  categoria: string;
  quando: string;
  texto: string;
}): string {
  return [
    `Olá${d.destinatario ? `, ${primeiroNome(d.destinatario)}` : ""}! Aqui é do ${d.instituicao}.`,
    `Queremos avisar que ${d.quando}, ${chamarResidente(d.residente)} teve: ${d.categoria.toLowerCase()}.`,
    d.texto.trim(),
    "A equipe está acompanhando. Se quiser conversar, é só responder ou ligar para a gente.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function textoVisita(d: { instituicao: string; residente: string; destinatario: string; dia: string; hora: string }): string {
  return `Olá, ${primeiroNome(d.destinatario)}! Aqui é do ${d.instituicao}. Sua visita a ${chamarResidente(d.residente)} está confirmada para ${d.dia} às ${d.hora}. Até lá!`;
}

export function textoAviso(d: { instituicao: string; destinatario: string | null; aviso: string }): string {
  return [`Olá${d.destinatario ? `, ${primeiroNome(d.destinatario)}` : ""}! Aqui é do ${d.instituicao}.`, d.aviso.trim()].join("\n");
}

export const TIPOS_MENSAGEM = { resumo: "Resumo do mês", intercorrencia: "Ocorrência de saúde", aviso: "Aviso geral", visita: "Visita", livre: "Mensagem livre" } as const;
