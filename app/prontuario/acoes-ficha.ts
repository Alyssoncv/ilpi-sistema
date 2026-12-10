"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { ADMINISTRA, AUXILIO, ESTADO_CIVIL, lerAnamnese, lerAtividades, PAGA_POR, RENDA } from "@/lib/admissao";
import { ABVDS, sugerirGrau } from "@/lib/dependencia";
import { calcularMorse, ITENS_MORSE, MOTIVOS_MORSE, NOMES_RISCO } from "@/lib/morse";
import { calcularBraden, ITENS_BRADEN, MOTIVOS_BRADEN, NOMES_RISCO_BRADEN } from "@/lib/braden";
import { MOTIVOS_PIA, proximaRevisaoPia } from "@/lib/pia";

function voltar(caminho: string, tipo: "aviso" | "erro", msg: string): never {
  redirect(`${caminho}${caminho.includes("?") ? "&" : "?"}${tipo}=${encodeURIComponent(msg)}`);
}

async function exigirFicha() {
  const perfil = await exigirPerfil();
  if (!podeEditarFicha(perfil)) redirect("/");
  return perfil;
}

const ID = /^[0-9a-f-]{36}$/;

export async function salvarFicha(f: FormData) {
  await exigirFicha();
  const id = String(f.get("residente_id") ?? "");
  if (!ID.test(id)) redirect("/prontuario");
  const destino = `/prontuario/${id}/ficha`;
  const t = (n: string) => String(f.get(n) ?? "").trim() || null;
  const opcao = (n: string, validas: [string, string][]) => {
    const v = t(n);
    return v && validas.some(([o]) => o === v) ? v : null;
  };
  const lista = (n: string, validas: [string, string][]) => f.getAll(n).map(String).filter((v) => validas.some(([o]) => o === v));
  const inteiro = (n: string) => {
    const v = t(n);
    if (v === null) return null;
    const x = Number(v);
    return Number.isInteger(x) && x >= 0 && x <= 30 ? x : null;
  };
  const dinheiro = (n: string) => {
    const v = t(n)?.replace(/\./g, "").replace(",", ".");
    if (!v) return null;
    const x = Number(v);
    return Number.isFinite(x) && x >= 0 ? x : null;
  };
  const data = (n: string) => {
    const v = t(n);
    return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null;
  };
  const simNao = (n: string) => (t(n) === "sim" ? true : t(n) === "nao" ? false : null);

  const ficha = {
    residente_id: id,
    data_entrada: data("data_entrada"),
    sexo: t("sexo") === "F" || t("sexo") === "M" ? t("sexo") : null,
    documento: t("documento"),
    estado_civil: opcao("estado_civil", ESTADO_CIVIL),
    endereco_anterior: t("endereco_anterior"),
    conjuge_nome: t("conjuge_nome"),
    conjuge_situacao: t("conjuge_situacao"),
    num_filhos: inteiro("num_filhos"),
    motivo_moradia: t("motivo_moradia"),
    representante_legal: t("representante_legal"),
    curatelado: t("curatelado") === "sim",
    curador_nome: t("curador_nome"),
    renda: lista("renda", RENDA),
    renda_trabalho: t("renda_trabalho"),
    administra_recursos: opcao("administra_recursos", ADMINISTRA),
    quem_administra: t("quem_administra"),
    procuracao_nome: t("procuracao_nome"),
    manutencao_paga_por: lista("manutencao_paga_por", PAGA_POR),
    valor_manutencao: dinheiro("valor_manutencao"),
    habitos: t("habitos"),
    preferencias: t("preferencias"),
    escolaridade: t("escolaridade"),
    profissao: t("profissao"),
    religiao: t("religiao"),
    medico_responsavel: t("medico_responsavel"),
    unidade_saude: t("unidade_saude"),
    hospital_referencia: t("hospital_referencia"),
    outros_servicos: t("outros_servicos"),
    cuidados_paliativos: t("cuidados_paliativos") === "sim",
    possui_laudo: simNao("possui_laudo"),
    autonomia_cognitiva: opcao("autonomia_cognitiva", [["sem_comprometimento", ""], ["com_comprometimento", ""]]),
    necessita_auxilio: lista("necessita_auxilio", AUXILIO),
    necessita_auxilio_outras: t("necessita_auxilio_outras"),
    historico: t("historico"),
    historico_atual: t("historico_atual"),
    anamnese: lerAnamnese((n) => String(f.get(n) ?? ""), (n) => f.getAll(n).map(String)),
    relacao_familia_com_idoso: t("relacao_familia_com_idoso"),
    relacao_idoso_com_familia: t("relacao_idoso_com_familia"),
    visao_equipe: t("visao_equipe"),
    intervencoes_vinculos: t("intervencoes_vinculos"),
    atividades_propostas: lerAtividades(
      f.getAll("ativ_nome").map(String),
      f.getAll("ativ_freq").map(String),
      f.getAll("ativ_obj").map(String),
    ),
  };

  // Familiares: linhas sem nome são descartadas.
  const nomes = f.getAll("fam_nome").map(String);
  const familiares = nomes
    .map((nome, i) => ({
      residente_id: id,
      ordem: i + 1,
      nome: nome.trim(),
      parentesco: String(f.getAll("fam_parentesco")[i] ?? "").trim() || null,
      telefone: String(f.getAll("fam_telefone")[i] ?? "").trim() || null,
      endereco: String(f.getAll("fam_endereco")[i] ?? "").trim() || null,
      impedido_visita: String(f.getAll("fam_impedido")[i] ?? "") === "sim",
      motivo_impedimento: String(f.getAll("fam_motivo")[i] ?? "").trim() || null,
    }))
    .filter((x) => x.nome);

  const sb = await supabaseServidor();
  const { error } = await sb.from("residentes_ficha").upsert(ficha);
  if (error) voltar(destino, "erro", error.message);
  const { error: e1 } = await sb.from("residentes_familiares").delete().eq("residente_id", id);
  if (e1) voltar(destino, "erro", e1.message);
  if (familiares.length) {
    const { error: e2 } = await sb.from("residentes_familiares").insert(familiares);
    if (e2) voltar(destino, "erro", e2.message);
  }
  revalidatePath(destino);
  voltar(destino, "aviso", "Ficha salva.");
}

export async function salvarDependencia(f: FormData) {
  const eu = await exigirFicha();
  const id = String(f.get("residente_id") ?? "");
  if (!ID.test(id)) redirect("/prontuario");
  const destino = `/prontuario/${id}/dependencia`;
  const respostas: Record<string, string> = {};
  for (const a of ABVDS) {
    const v = String(f.get(`abvd_${a.id}`) ?? "");
    if (a.opcoes.some((o) => o.valor === v)) respostas[a.id] = v;
  }
  if (Object.keys(respostas).length < ABVDS.length) voltar(destino, "erro", "Responda todas as atividades.");
  const cognitivo = String(f.get("cognitivo") ?? "") === "sim";
  const sugerido = sugerirGrau(respostas, cognitivo);
  const grau = Number(f.get("grau") ?? sugerido);
  if (![1, 2, 3].includes(grau)) voltar(destino, "erro", "Escolha o grau.");
  const justificativa = String(f.get("justificativa") ?? "").trim() || null;
  if (grau !== sugerido && !justificativa) voltar(destino, "erro", "O grau escolhido é diferente do sugerido: escreva a justificativa.");
  const dataAval = String(f.get("avaliado_em") ?? "");
  const t = (n: string) => String(f.get(n) ?? "").trim() || null;

  const sb = await supabaseServidor();
  const { error } = await sb.from("avaliacoes_dependencia").insert({
    residente_id: id,
    avaliado_em: /^\d{4}-\d{2}-\d{2}$/.test(dataAval) ? dataAval : undefined,
    respostas,
    comprometimento_cognitivo: cognitivo,
    grau_sugerido: sugerido,
    grau,
    justificativa,
    cuidados_enfermagem: t("cuidados_enfermagem"),
    dispositivos: t("dispositivos"),
    frequencia_decubito: t("frequencia_decubito"),
    registrado_por: eu.id,
  });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath(destino);
  revalidatePath(`/prontuario/${id}`);
  voltar(destino, "aviso", `Avaliação salva: grau ${["", "I", "II", "III"][grau]}.`);
}

export async function salvarMorse(f: FormData) {
  const eu = await exigirFicha();
  const id = String(f.get("residente_id") ?? "");
  if (!ID.test(id)) redirect("/prontuario");
  const destino = `/prontuario/${id}/morse`;
  const respostas: Record<string, number> = {};
  for (const i of ITENS_MORSE) respostas[i.id] = Number(f.get(`m_${i.id}`) ?? NaN);
  const r = calcularMorse(respostas);
  if (!r) voltar(`${destino}?nova=1`, "erro", "Responda os 6 itens.");
  const motivo = String(f.get("motivo") ?? "");
  const dataAval = String(f.get("avaliado_em") ?? "");
  const sb = await supabaseServidor();
  const { error } = await sb.from("avaliacoes_morse").insert({
    residente_id: id,
    avaliado_em: /^\d{4}-\d{2}-\d{2}$/.test(dataAval) ? dataAval : undefined,
    motivo: MOTIVOS_MORSE.some(([m]) => m === motivo) ? motivo : "rotina",
    respostas,
    pontos: r.pontos,
    risco: r.risco,
    observacao: String(f.get("observacao") ?? "").trim() || null,
    registrado_por: eu.id,
  });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath(destino);
  revalidatePath(`/prontuario/${id}`);
  voltar(destino, "aviso", `Morse salva: ${r.pontos} pontos, ${NOMES_RISCO[r.risco].toLowerCase()}.`);
}

export async function salvarBraden(f: FormData) {
  const eu = await exigirFicha();
  const id = String(f.get("residente_id") ?? "");
  if (!ID.test(id)) redirect("/prontuario");
  const destino = `/prontuario/${id}/braden`;
  const respostas: Record<string, number> = {};
  for (const i of ITENS_BRADEN) respostas[i.id] = Number(f.get(`b_${i.id}`) ?? NaN);
  const r = calcularBraden(respostas);
  if (!r) voltar(`${destino}?nova=1`, "erro", "Responda os 6 itens.");
  const motivo = String(f.get("motivo") ?? "");
  const dataAval = String(f.get("avaliado_em") ?? "");
  const sb = await supabaseServidor();
  const { error } = await sb.from("avaliacoes_braden").insert({
    residente_id: id,
    avaliado_em: /^\d{4}-\d{2}-\d{2}$/.test(dataAval) ? dataAval : undefined,
    motivo: MOTIVOS_BRADEN.some(([m]) => m === motivo) ? motivo : "rotina",
    respostas,
    pontos: r.pontos,
    risco: r.risco,
    observacao: String(f.get("observacao") ?? "").trim() || null,
    registrado_por: eu.id,
  });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath(destino);
  revalidatePath(`/prontuario/${id}`);
  voltar(destino, "aviso", `Braden salva: ${r.pontos} pontos, ${NOMES_RISCO_BRADEN[r.risco].toLowerCase()}.`);
}

export async function registrarRevisaoPia(f: FormData) {
  const eu = await exigirFicha();
  const id = String(f.get("residente_id") ?? "");
  if (!ID.test(id)) redirect("/prontuario");
  const destino = `/prontuario/${id}/pia`;
  const dataRev = String(f.get("revisado_em") ?? "");
  const revisado = /^\d{4}-\d{2}-\d{2}$/.test(dataRev) ? dataRev : null;
  if (!revisado) voltar(destino, "erro", "Informe a data da revisão.");
  const motivo = String(f.get("motivo") ?? "");
  const sb = await supabaseServidor();
  const { error } = await sb.from("pia_revisoes").insert({
    residente_id: id,
    revisado_em: revisado,
    motivo: MOTIVOS_PIA.some(([m]) => m === motivo) ? motivo : "trimestral",
    proxima_revisao: proximaRevisaoPia(revisado),
    participantes: String(f.get("participantes") ?? "").trim() || null,
    observacao: String(f.get("observacao") ?? "").trim() || null,
    registrado_por: eu.id,
  });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath(destino);
  voltar(destino, "aviso", `Revisão registrada. Próxima até ${proximaRevisaoPia(revisado).split("-").reverse().join("/")}.`);
}
