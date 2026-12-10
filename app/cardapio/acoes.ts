"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { podeEditarCardapio, REFEICOES, segundaDaSemana, somarDias, sugerirVespera } from "@/lib/cardapio";
import { lerPdfCardapio } from "@/lib/cardapio-pdf";
import { diaLocal } from "@/lib/tarefas";

function texto(f: FormData, n: string) {
  return String(f.get(n) ?? "").trim();
}
function voltar(caminho: string, tipo: "aviso" | "erro", msg: string): never {
  const sep = caminho.includes("?") ? "&" : "?";
  redirect(`${caminho}${sep}${tipo}=${encodeURIComponent(msg)}`);
}

async function exigirEditor() {
  const perfil = await exigirPerfil();
  if (!podeEditarCardapio(perfil)) redirect("/cardapio");
  return perfil;
}

/** Segunda-feira da semana seguinte à de hoje. */
function proximaSegunda(): string {
  return somarDias(segundaDaSemana(diaLocal(new Date())), 7);
}

/**
 * Lê o PDF já enviado ao armazenamento e monta (ou refaz) o cardápio da semana.
 * Chamado pela tela depois do envio do arquivo. Devolve o id para abrir a conferência.
 */
export async function importarCardapio(caminho: string, semanaEscolhida: string): Promise<{ id?: string; erro?: string; aviso?: string }> {
  const eu = await exigirEditor();
  if (!/^cardapios\/[\w-]+\.pdf$/.test(caminho)) return { erro: "Arquivo inválido." };
  const sb = await supabaseServidor();
  const { data: arquivo, error: erroArquivo } = await sb.storage.from("documentos").download(caminho);
  if (erroArquivo || !arquivo) return { erro: `Não foi possível abrir o PDF: ${erroArquivo?.message ?? ""}` };

  let lido: Awaited<ReturnType<typeof lerPdfCardapio>> = { semana: null, itens: [] };
  try {
    lido = await lerPdfCardapio(new Uint8Array(await arquivo.arrayBuffer()), new Date());
  } catch {
    // PDF que não abre: segue com o cardápio vazio para digitar.
  }
  const semana = /^\d{4}-\d{2}-\d{2}$/.test(semanaEscolhida) ? segundaDaSemana(semanaEscolhida) : (lido.semana ?? proximaSegunda());

  const { data: existente } = await sb.from("cardapios").select("id, status").eq("semana", semana).maybeSingle();
  let id = existente?.id as string | undefined;
  if (id) {
    const { error } = await sb.from("cardapios").update({ arquivo: caminho }).eq("id", id);
    if (error) return { erro: error.message };
  } else {
    const { data, error } = await sb.from("cardapios").insert({ semana, arquivo: caminho, criado_por: eu.id }).select("id").single();
    if (error || !data) return { erro: error?.message ?? "Não foi possível criar o cardápio." };
    id = data.id as string;
  }

  if (lido.itens.length) {
    await sb.from("cardapio_itens").delete().eq("cardapio_id", id);
    const { error } = await sb.from("cardapio_itens").insert(
      lido.itens.map((i) => ({ cardapio_id: id, dia: somarDias(semana, i.dia), refeicao: i.refeicao, prato: i.prato, pastosa: i.pastosa })),
    );
    if (error) return { erro: error.message };
    // Sugestões de véspera só num cardápio novo ou ainda sem véspera.
    const { count } = await sb.from("cardapio_vespera").select("id", { count: "exact", head: true }).eq("cardapio_id", id);
    if (!count) {
      const { data: cfg } = await sb.from("config_cozinha").select("h_vespera").single();
      const sugestoes = sugerirVespera(lido.itens);
      if (sugestoes.length) {
        await sb.from("cardapio_vespera").insert(
          sugestoes.map((s) => ({ cardapio_id: id, dia: somarDias(semana, s.dia), horario: cfg?.h_vespera ?? "14:00", texto: s.texto })),
        );
      }
    }
    if (existente?.status === "publicado") await sb.rpc("publicar_cardapio", { p_id: id });
  }
  revalidatePath("/cardapio");
  if (!lido.itens.length) {
    return { id, aviso: "Não consegui ler o texto deste PDF (pode ser uma foto). Preencha o cardápio abaixo." };
  }
  return {
    id,
    aviso: `Li ${lido.itens.length} refeições${lido.semana ? "" : " (a semana não estava no título; confira a data)"}. Confira e publique.`,
  };
}

export async function criarCardapioVazio(f: FormData) {
  const eu = await exigirEditor();
  const semana = segundaDaSemana(texto(f, "semana") || proximaSegunda());
  const sb = await supabaseServidor();
  const { data: existente } = await sb.from("cardapios").select("id").eq("semana", semana).maybeSingle();
  if (existente) redirect(`/cardapio/${existente.id}`);
  const { data, error } = await sb.from("cardapios").insert({ semana, criado_por: eu.id }).select("id").single();
  if (error || !data) voltar("/cardapio", "erro", error?.message ?? "Não foi possível criar.");
  redirect(`/cardapio/${data.id}`);
}

/** Salva a grade da semana e as tarefas de véspera. Com acao=publicar, publica e gera as tarefas. */
export async function salvarCardapio(f: FormData) {
  await exigirEditor();
  const id = texto(f, "id");
  const destino = `/cardapio/${id}`;
  const sb = await supabaseServidor();
  const { data: card } = await sb.from("cardapios").select("id, semana, status").eq("id", id).maybeSingle();
  if (!card) voltar("/cardapio", "erro", "Cardápio não encontrado.");

  const itens = [];
  for (let d = 0; d < 7; d++) {
    for (const r of REFEICOES) {
      const prato = texto(f, `prato_${d}_${r.id}`);
      const pastosa = texto(f, `pastosa_${d}_${r.id}`);
      if (prato || pastosa) itens.push({ cardapio_id: id, dia: somarDias(card.semana, d), refeicao: r.id, prato, pastosa });
    }
  }
  const { error: e1 } = await sb.from("cardapio_itens").delete().eq("cardapio_id", id);
  if (e1) voltar(destino, "erro", e1.message);
  if (itens.length) {
    const { error } = await sb.from("cardapio_itens").insert(itens);
    if (error) voltar(destino, "erro", error.message);
  }

  // Véspera: mantém o id das linhas existentes (as tarefas ficam ligadas a ele).
  const ids = f.getAll("v_id").map(String);
  const dias = f.getAll("v_dia").map(String);
  const horas = f.getAll("v_hora").map(String);
  const textos = f.getAll("v_texto").map((t) => String(t).trim());
  const { data: atuais } = await sb.from("cardapio_vespera").select("id").eq("cardapio_id", id);
  const manter = new Set<string>();
  for (let i = 0; i < textos.length; i++) {
    if (!textos[i] || !/^\d{4}-\d{2}-\d{2}$/.test(dias[i] ?? "")) continue;
    const linha = { cardapio_id: id, dia: dias[i], horario: horas[i] || "14:00", texto: textos[i] };
    if (ids[i]) {
      manter.add(ids[i]);
      const { error } = await sb.from("cardapio_vespera").update(linha).eq("id", ids[i]);
      if (error) voltar(destino, "erro", error.message);
    } else {
      const { error } = await sb.from("cardapio_vespera").insert(linha);
      if (error) voltar(destino, "erro", error.message);
    }
  }
  const remover = (atuais ?? []).map((a) => a.id as string).filter((x) => !manter.has(x));
  if (remover.length) await sb.from("cardapio_vespera").delete().in("id", remover);

  revalidatePath("/cardapio");
  if (texto(f, "acao") === "publicar" || card.status === "publicado") {
    const { data: qtd, error } = await sb.rpc("publicar_cardapio", { p_id: id });
    if (error) voltar(destino, "erro", error.message);
    voltar(
      "/cardapio",
      "aviso",
      card.status === "publicado"
        ? `Cardápio atualizado. ${qtd ?? 0} tarefa(s) da semana conferida(s); as que já foram feitas não mudam.`
        : `Cardápio publicado. ${qtd ?? 0} tarefa(s) criada(s) para a cozinha e os cuidadores.`,
    );
  }
  voltar(destino, "aviso", "Rascunho salvo. A equipe só vê depois de publicar.");
}

export async function apagarRascunho(f: FormData) {
  await exigirEditor();
  const sb = await supabaseServidor();
  const { error } = await sb.from("cardapios").delete().eq("id", texto(f, "id")).eq("status", "rascunho");
  if (error) voltar("/cardapio", "erro", error.message);
  revalidatePath("/cardapio");
  voltar("/cardapio", "aviso", "Rascunho apagado.");
}

/** Marcações da nutricionista: dieta pastosa e ajuda para comer. */
export async function salvarMarcacoes(f: FormData) {
  await exigirEditor();
  const sb = await supabaseServidor();
  const pastosa = new Set(f.getAll("pastosa").map(String));
  const ajuda = new Set(f.getAll("ajuda").map(String));
  const { data: residentes } = await sb.from("residentes").select("id, dieta_pastosa, ajuda_alimentar").eq("ativo", true);
  let mudou = 0;
  for (const r of residentes ?? []) {
    const p = pastosa.has(r.id);
    const a = ajuda.has(r.id);
    if (p === r.dieta_pastosa && a === r.ajuda_alimentar) continue;
    const { error } = await sb.rpc("marcar_dieta", { p_residente: r.id, p_pastosa: p, p_ajuda: a });
    if (error) voltar("/cardapio/idosos", "erro", error.message);
    mudou++;
  }
  if (mudou) await sb.rpc("sincronizar_cozinha_futuro");
  revalidatePath("/cardapio");
  voltar("/cardapio/idosos", "aviso", mudou ? `${mudou} idoso(s) atualizado(s). As tarefas da semana já mostram a mudança.` : "Nada mudou.");
}

export async function salvarConfigCozinha(f: FormData) {
  await exigirPerfil(["admin"]);
  const hora = (n: string, padrao: string) => (/^\d{2}:\d{2}$/.test(texto(f, n)) ? texto(f, n) : padrao);
  const sb = await supabaseServidor();
  const { error } = await sb
    .from("config_cozinha")
    .update({
      area_cozinha_id: texto(f, "area_cozinha_id") || null,
      area_ajuda_id: texto(f, "area_ajuda_id") || null,
      ...Object.fromEntries(REFEICOES.map((r) => [`h_${r.id}`, hora(`h_${r.id}`, r.padrao)])),
      h_vespera: hora("h_vespera", "14:00"),
    })
    .eq("id", true);
  if (error) voltar("/admin/configuracoes", "erro", error.message);
  await sb.rpc("sincronizar_cozinha_futuro");
  revalidatePath("/admin/configuracoes");
  voltar("/admin/configuracoes", "aviso", "Configuração da cozinha salva.");
}
