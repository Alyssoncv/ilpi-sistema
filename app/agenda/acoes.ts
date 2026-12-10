"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { campoDataHoraParaIso, excedeLimite, localParaIso } from "@/lib/agenda";
import { limitesDoDia } from "@/lib/tarefas";
import { lerConfig } from "./dados";

function texto(f: FormData, n: string) {
  return String(f.get(n) ?? "").trim();
}
function opcional(f: FormData, n: string) {
  return texto(f, n) || null;
}
function voltar(caminho: string, tipo: "aviso" | "erro", msg: string): never {
  const sep = caminho.includes("?") ? "&" : "?";
  redirect(`${caminho}${sep}${tipo}=${encodeURIComponent(msg)}`);
}

// ------------------------------------------------------------------ Visitas
export async function agendarVisita(f: FormData) {
  const eu = await exigirPerfil(GESTORES);
  const dia = texto(f, "dia");
  const hora = texto(f, "hora");
  const destino = `/visitas?dia=${dia}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !/^\d{2}:\d{2}$/.test(hora)) voltar(destino, "erro", "Escolha o dia e o horário.");
  const cfg = await lerConfig();
  const duracao = Number(texto(f, "duracao_min")) || cfg.visita_duracao_min;
  const inicio = localParaIso(dia, hora);
  const fim = new Date(new Date(inicio).getTime() + duracao * 60_000).toISOString();

  const sb = await supabaseServidor();
  const { inicio: d0, fim: d1 } = limitesDoDia(dia);
  const { data: doDia } = await sb.from("visitas").select("inicio, fim, status").gte("inicio", d0).lt("inicio", d1);
  if (excedeLimite(cfg, { inicio, fim }, doDia ?? []) && f.get("forcar") !== "on") {
    voltar(destino, "erro", `Esse horário já tem ${cfg.visita_max_simultaneas} visita(s). Marque "Agendar mesmo assim" para confirmar.`);
  }

  const preparo = texto(f, "preparo") || "padrao";
  const uuid = /^[0-9a-f-]{36}$/;
  const [tipoPreparo, idPreparo = ""] = preparo.split(":");
  const { error } = await sb.from("visitas").insert({
    preparo_criar: preparo !== "nenhum",
    preparo_area_id: tipoPreparo === "area" && uuid.test(idPreparo) ? idPreparo : null,
    preparo_responsavel_id: tipoPreparo === "pessoa" && uuid.test(idPreparo) ? idPreparo : null,
    residente_id: texto(f, "residente_id"),
    visitante_nome: texto(f, "visitante_nome"),
    parentesco: opcional(f, "parentesco"),
    telefone: opcional(f, "telefone"),
    qtd_pessoas: Number(texto(f, "qtd_pessoas")) || 1,
    inicio,
    fim,
    observacoes: opcional(f, "observacoes"),
    criado_por: eu.id,
  });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath("/visitas");
  voltar(destino, "aviso", `Visita agendada para ${dia.split("-").reverse().join("/")} às ${hora}.`);
}

export async function mudarStatusVisita(f: FormData) {
  await exigirPerfil(GESTORES);
  const destino = texto(f, "voltar") || "/visitas";
  const sb = await supabaseServidor();
  const { error } = await sb.from("visitas").update({ status: texto(f, "status") }).eq("id", texto(f, "id"));
  if (error) voltar(destino, "erro", error.message);
  revalidatePath("/visitas");
  redirect(destino);
}

export async function presencaVisita(f: FormData) {
  await exigirPerfil();
  const destino = texto(f, "voltar") || "/visitas";
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("registrar_presenca_visita", { p_visita: texto(f, "id"), p_evento: texto(f, "evento") });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath("/visitas");
  redirect(destino);
}

// ------------------------------------------------------------------ Consultas
function dadosConsulta(f: FormData) {
  const data_hora = campoDataHoraParaIso(texto(f, "data_hora"));
  return {
    residente_id: texto(f, "residente_id"),
    tipo: texto(f, "tipo"),
    descricao: texto(f, "descricao"),
    profissional: opcional(f, "profissional"),
    local_tipo: texto(f, "local_tipo"),
    endereco: opcional(f, "endereco"),
    data_hora,
    saida_em: campoDataHoraParaIso(texto(f, "saida_em")),
    acompanhante_id: opcional(f, "acompanhante_id"),
    transporte: opcional(f, "transporte"),
    preparo: opcional(f, "preparo"),
    preparo_em: campoDataHoraParaIso(texto(f, "preparo_em")),
  };
}

export async function salvarConsulta(f: FormData) {
  const eu = await exigirPerfil(GESTORES);
  const id = opcional(f, "id");
  const destino = id ? `/consultas/${id}` : "/consultas";
  const dados = dadosConsulta(f);
  if (!dados.residente_id || !dados.descricao || !dados.data_hora)
    voltar(destino, "erro", "Informe residente, descrição e data e hora.");
  const sb = await supabaseServidor();
  if (id) {
    const { error } = await sb
      .from("consultas")
      .update({ ...dados, status: texto(f, "status") || "agendada", resultado: opcional(f, "resultado") })
      .eq("id", id);
    if (error) voltar(destino, "erro", error.message);
    revalidatePath("/consultas");
    voltar(destino, "aviso", "Consulta atualizada.");
  }
  const { data, error } = await sb.from("consultas").insert({ ...dados, criado_por: eu.id }).select("id").single();
  if (error) voltar(destino, "erro", error.message);
  const pedido = opcional(f, "pedido_id");
  if (pedido) await sb.rpc("resolver_pedido_exame", { p_pedido: pedido, p_consulta: data.id, p_dispensar: null });
  revalidatePath("/consultas");
  voltar(`/consultas/${data.id}`, "aviso", "Consulta agendada. As tarefas da equipe foram criadas.");
}

/** Registra um documento já enviado pelo navegador direto ao armazenamento. */
export async function registrarAnexo(consultaId: string, caminho: string, descricao: string) {
  const eu = await exigirPerfil(GESTORES);
  if (!caminho.startsWith(`consultas/${consultaId}/`)) return { erro: "Caminho inválido." };
  const sb = await supabaseServidor();
  const { error } = await sb
    .from("consulta_anexos")
    .insert({ consulta_id: consultaId, caminho, descricao: descricao.trim() || null, enviado_por: eu.id });
  if (error) return { erro: error.message };
  revalidatePath(`/consultas/${consultaId}`);
  return { erro: null };
}

// ------------------------------------------------------------------ Configuração
export async function salvarConfigAgenda(f: FormData) {
  await exigirPerfil(["admin"]);
  const sb = await supabaseServidor();
  const { error } = await sb
    .from("config_agenda")
    .update({
      visita_inicio: texto(f, "visita_inicio"),
      visita_fim: texto(f, "visita_fim"),
      visita_duracao_min: Number(texto(f, "visita_duracao_min")),
      visita_intervalo_min: Number(texto(f, "visita_intervalo_min")),
      visita_max_simultaneas: Number(texto(f, "visita_max_simultaneas")),
      visita_dias: f.getAll("visita_dias").map(Number),
      area_preparo_visita_id: opcional(f, "area_preparo_visita_id"),
      area_consultas_id: opcional(f, "area_consultas_id"),
    })
    .eq("id", true);
  if (error) voltar("/admin/configuracoes", "erro", error.message);
  voltar("/admin/configuracoes", "aviso", "Configuração salva.");
}
