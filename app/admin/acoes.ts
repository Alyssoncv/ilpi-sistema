"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseAdmin, supabaseServidor } from "@/lib/supabase/server";
import { diaLocal, usuarioParaEmail, usuarioValido } from "@/lib/tarefas";

const DOMINIO = process.env.NEXT_PUBLIC_DOMINIO_LOGIN || "equipe.ilpi.app";

function texto(f: FormData, nome: string): string {
  return String(f.get(nome) ?? "").trim();
}
function opcional(f: FormData, nome: string): string | null {
  return texto(f, nome) || null;
}
function voltarCom(caminho: string, tipo: "aviso" | "erro", msg: string): never {
  redirect(`${caminho}?${tipo}=${encodeURIComponent(msg)}`);
}

// ---------------------------------------------------------------- Equipe
export async function criarColaborador(f: FormData) {
  await exigirPerfil(["admin"]);
  const usuario = texto(f, "usuario").toLowerCase();
  const senha = texto(f, "senha");
  const nome = texto(f, "nome");
  if (!nome) voltarCom("/admin/equipe", "erro", "Informe o nome.");
  if (!usuarioValido(usuario))
    voltarCom("/admin/equipe", "erro", "Usuário deve ter de 3 a 40 letras minúsculas, números, ponto ou traço.");
  if (senha.length < 6) voltarCom("/admin/equipe", "erro", "A senha precisa ter pelo menos 6 caracteres.");

  const admin = supabaseAdmin();
  const { data, error } = await admin.auth.admin.createUser({
    email: usuarioParaEmail(usuario, DOMINIO),
    password: senha,
    email_confirm: true,
  });
  if (error || !data.user) voltarCom("/admin/equipe", "erro", `Não foi possível criar o login: ${error?.message}`);

  const { error: erroPerfil } = await admin.from("perfis").insert({
    id: data.user.id,
    nome,
    usuario,
    papel: texto(f, "papel") || "colaborador",
    area_id: opcional(f, "area_id"),
    turno: opcional(f, "turno"),
  });
  if (erroPerfil) {
    await admin.auth.admin.deleteUser(data.user.id);
    voltarCom("/admin/equipe", "erro", `Não foi possível criar o perfil: ${erroPerfil.message}`);
  }
  revalidatePath("/admin/equipe");
  voltarCom("/admin/equipe", "aviso", `${nome} cadastrado(a). Usuário: ${usuario}`);
}

export async function atualizarColaborador(f: FormData) {
  const eu = await exigirPerfil(["admin"]);
  const id = texto(f, "id");
  const papel = texto(f, "papel");
  if (id === eu.id && papel !== "admin") voltarCom("/admin/equipe", "erro", "Você não pode tirar seu próprio acesso de administrador.");
  const sb = await supabaseServidor();
  const { error } = await sb
    .from("perfis")
    .update({
      papel,
      area_id: opcional(f, "area_id"),
      turno: opcional(f, "turno"),
      da_medicacao: f.get("da_medicacao") === "on",
      aprova_receitas: f.get("aprova_receitas") === "on",
      nutricionista: f.get("nutricionista") === "on",
      registro_profissional: opcional(f, "registro_profissional"),
    })
    .eq("id", id);
  if (error) voltarCom("/admin/equipe", "erro", error.message);
  revalidatePath("/admin/equipe");
  voltarCom("/admin/equipe", "aviso", "Alterações salvas.");
}

export async function alternarAtivo(f: FormData) {
  const eu = await exigirPerfil(["admin"]);
  const id = texto(f, "id");
  const ativar = texto(f, "ativar") === "1";
  if (id === eu.id) voltarCom("/admin/equipe", "erro", "Você não pode desativar o próprio acesso.");
  const admin = supabaseAdmin();
  // Desativar bloqueia o login imediatamente; o histórico de registros é mantido.
  const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: ativar ? "none" : "876000h" });
  if (error) voltarCom("/admin/equipe", "erro", error.message);
  await admin.from("perfis").update({ ativo: ativar }).eq("id", id);
  revalidatePath("/admin/equipe");
  voltarCom("/admin/equipe", "aviso", ativar ? "Acesso reativado." : "Acesso desativado.");
}

export async function trocarSenha(f: FormData) {
  await exigirPerfil(["admin"]);
  const senha = texto(f, "senha");
  if (senha.length < 6) voltarCom("/admin/equipe", "erro", "A senha precisa ter pelo menos 6 caracteres.");
  const { error } = await supabaseAdmin().auth.admin.updateUserById(texto(f, "id"), { password: senha });
  if (error) voltarCom("/admin/equipe", "erro", error.message);
  voltarCom("/admin/equipe", "aviso", "Senha trocada.");
}

// ---------------------------------------------------------------- Áreas
export async function criarArea(f: FormData) {
  await exigirPerfil(["admin"]);
  const sb = await supabaseServidor();
  const { error } = await sb.from("areas").insert({ nome: texto(f, "nome") });
  if (error) voltarCom("/admin/areas", "erro", error.message);
  revalidatePath("/admin/areas");
  voltarCom("/admin/areas", "aviso", "Área criada.");
}

export async function alternarArea(f: FormData) {
  await exigirPerfil(["admin"]);
  const sb = await supabaseServidor();
  await sb.from("areas").update({ ativa: texto(f, "ativar") === "1" }).eq("id", texto(f, "id"));
  revalidatePath("/admin/areas");
  redirect("/admin/areas");
}

// ---------------------------------------------------------------- Residentes
export async function salvarResidente(f: FormData) {
  await exigirPerfil(GESTORES);
  const id = opcional(f, "id");
  const grau = texto(f, "grau_dependencia");
  const dados = {
    nome: texto(f, "nome"),
    data_nascimento: opcional(f, "data_nascimento"),
    quarto: opcional(f, "quarto"),
    grau_dependencia: grau ? Number(grau) : null,
    alergias: opcional(f, "alergias"),
    diagnosticos: opcional(f, "diagnosticos"),
    plano_saude: opcional(f, "plano_saude"),
    cartao_sus: opcional(f, "cartao_sus"),
    responsavel_nome: opcional(f, "responsavel_nome"),
    responsavel_telefone: opcional(f, "responsavel_telefone"),
    autoriza_foto: f.get("autoriza_foto") === "on",
    observacoes: opcional(f, "observacoes"),
    ativo: id ? f.get("ativo") === "on" : true,
  };
  if (!dados.nome) voltarCom(id ? `/admin/residentes/${id}` : "/admin/residentes", "erro", "Informe o nome.");
  if (id) {
    const tipo = opcional(f, "saida_tipo");
    const saida = tipo && ["obito", "alta", "transferencia"].includes(tipo) ? tipo : null;
    const data = saida ? opcional(f, "saida_data") : null;
    if (saida && !data) voltarCom(`/admin/residentes/${id}`, "erro", "Informe a data da saída.");
    Object.assign(dados, { saida_tipo: saida, saida_data: data, saida_obs: saida ? opcional(f, "saida_obs") : null });
    if (saida) dados.ativo = false;
  }
  const sb = await supabaseServidor();
  const { error } = id
    ? await sb.from("residentes").update(dados).eq("id", id)
    : await sb.from("residentes").insert(dados);
  if (error) voltarCom(id ? `/admin/residentes/${id}` : "/admin/residentes", "erro", error.message);
  revalidatePath("/admin/residentes");
  voltarCom("/admin/residentes", "aviso", `${dados.nome} salvo(a).`);
}

// ---------------------------------------------------------------- Modelos de tarefa
function lerHorarios(valor: string): string[] | null {
  const lista = valor
    .split(/[,;\s]+/)
    .map((h) => h.trim())
    .filter(Boolean)
    .map((h) => (/^\d{1,2}$/.test(h) ? `${h}:00` : h.replace("h", ":")));
  if (!lista.length || !lista.every((h) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(h))) return null;
  return [...new Set(lista.map((h) => h.padStart(5, "0")))].sort();
}

export async function salvarModelo(f: FormData) {
  const eu = await exigirPerfil(GESTORES);
  const id = opcional(f, "id");
  const destino = id ? `/admin/modelos/${id}` : "/admin/modelos";
  const horarios = lerHorarios(texto(f, "horarios"));
  if (!horarios) voltarCom(destino, "erro", "Horários inválidos. Use o formato 08:00, 14:30.");
  const recorrencia = texto(f, "recorrencia");
  const dias = f.getAll("dias_semana").map(Number);
  if (recorrencia === "semanal" && !dias.length) voltarCom(destino, "erro", "Escolha os dias da semana.");
  if (recorrencia === "unica" && !texto(f, "data_unica")) voltarCom(destino, "erro", "Escolha a data.");

  const base = {
    titulo: texto(f, "titulo"),
    instrucoes: opcional(f, "instrucoes"),
    area_id: texto(f, "area_id"),
    turno: opcional(f, "turno"),
    responsavel_id: opcional(f, "responsavel_id"),
    local: opcional(f, "local"),
    recorrencia,
    dias_semana: recorrencia === "semanal" ? dias : [],
    data_unica: recorrencia === "unica" ? texto(f, "data_unica") : null,
    horarios,
    tolerancia_min: Number(texto(f, "tolerancia_min") || 60),
    exige_foto: texto(f, "exige_foto"),
    alertar: f.get("alertar") === "on",
    ativo: id ? f.get("ativo") === "on" : true,
  };
  if (!base.titulo || !base.area_id) voltarCom(destino, "erro", "Informe o título e a área.");

  const sb = await supabaseServidor();
  if (id) {
    const { error } = await sb
      .from("modelos_tarefa")
      .update({ ...base, residente_id: opcional(f, "residente_id") })
      .eq("id", id);
    if (error) voltarCom(destino, "erro", error.message);
    revalidatePath("/admin/modelos");
    voltarCom("/admin/modelos", "aviso", "Modelo atualizado. Vale para as próximas tarefas geradas.");
  }

  // Na criação, um modelo para cada residente marcado (ex.: banho de cada idoso).
  const residentes = f.getAll("residente_ids").map(String).filter(Boolean);
  const linhas = (residentes.length ? residentes : [null]).map((r) => ({ ...base, residente_id: r, criado_por: eu.id }));
  const { error } = await sb.from("modelos_tarefa").insert(linhas);
  if (error) voltarCom(destino, "erro", error.message);

  if (f.get("gerar_hoje") === "on") await sb.rpc("gerar_tarefas", { p_dia: diaLocal(new Date()) });
  revalidatePath("/admin/modelos");
  voltarCom("/admin/modelos", "aviso", `${linhas.length} modelo(s) criado(s).`);
}

export async function gerarHoje() {
  await exigirPerfil(GESTORES);
  const sb = await supabaseServidor();
  const { data, error } = await sb.rpc("gerar_tarefas", { p_dia: diaLocal(new Date()) });
  if (error) voltarCom("/admin/modelos", "erro", error.message);
  voltarCom("/admin/modelos", "aviso", `${data ?? 0} tarefa(s) nova(s) criada(s) para hoje.`);
}
