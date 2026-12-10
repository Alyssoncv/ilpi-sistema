"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CONDICOES, CRITERIOS, lerMetas, lerRede } from "@/lib/pais";
import { exigirPerfil } from "@/lib/sessao";
import { podeIndicadores } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";

const ID = /^[0-9a-f-]{36}$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;
function voltar(caminho: string, tipo: "aviso" | "erro", msg: string): never {
  redirect(`${caminho}${caminho.includes("?") ? "&" : "?"}${tipo}=${encodeURIComponent(msg)}`);
}
async function exigir() {
  const perfil = await exigirPerfil();
  if (!podeIndicadores(perfil)) redirect("/pais");
  return perfil;
}

/** Cria um PAIS novo (a cada 2 anos) ou salva o atual. */
export async function salvarPais(f: FormData) {
  await exigir();
  const g = (n: string) => String(f.get(n) ?? "").trim();
  const id = g("id");
  const destino = id ? "/pais/editar" : "/pais/editar?novo=1";
  const inicio = g("vigencia_inicio");
  const fim = g("vigencia_fim");
  if (!DATA.test(inicio) || !DATA.test(fim) || fim <= inicio) voltar(destino, "erro", "Confira as datas de vigência.");
  if (!g("versao")) voltar(destino, "erro", "Informe a versão.");
  const cuidados: Record<string, string> = {};
  for (const c of CONDICOES) if (g(`cuidado_${c.id}`)) cuidados[c.id] = g(`cuidado_${c.id}`);
  const linha = {
    versao: g("versao"),
    descricao: g("descricao") || null,
    vigencia_inicio: inicio,
    vigencia_fim: fim,
    articulacao: { orgao: g("art_orgao"), contato: g("art_contato"), pactuacoes: g("art_pactuacoes") },
    rede: lerRede(g, Number(g("rede_linhas")) || 0),
    cuidados,
    outras_condicoes: g("outras_condicoes") || null,
    metas: lerMetas(g, Number(g("meta_linhas")) || 0),
  };
  const sb = await supabaseServidor();
  const { error } = id && ID.test(id) ? await sb.from("pais_planos").update(linha).eq("id", id) : await sb.from("pais_planos").insert(linha);
  if (error) voltar(destino, "erro", error.message);
  revalidatePath("/pais");
  voltar("/pais", "aviso", "PAIS salvo.");
}

/** Avaliação anual (art. 38): acesso, resolubilidade e humanização. */
export async function salvarAvaliacaoPais(f: FormData) {
  await exigir();
  const g = (n: string) => String(f.get(n) ?? "").trim();
  const plano = g("plano_id");
  const ano = Number(g("ano"));
  if (!ID.test(plano) || !Number.isInteger(ano)) redirect("/pais");
  const linha: Record<string, unknown> = { plano_id: plano, ano, avaliado_em: new Date().toISOString().slice(0, 10) };
  for (const c of CRITERIOS) linha[c.id] = { evidencia: g(`${c.id}_evidencia`), resultado: g(`${c.id}_resultado`), acao: g(`${c.id}_acao`) };
  const sb = await supabaseServidor();
  const { error } = await sb.from("pais_avaliacoes").upsert(linha);
  if (error) voltar("/pais", "erro", error.message);
  revalidatePath("/pais");
  voltar("/pais", "aviso", `Avaliação de ${ano} salva.`);
}
