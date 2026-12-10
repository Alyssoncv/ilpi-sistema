"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CENARIOS, lerContatos, type DadosContingencia } from "@/lib/contingencia";
import { exigirPerfil } from "@/lib/sessao";
import { podeIndicadores } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
function voltar(caminho: string, tipo: "aviso" | "erro", msg: string): never {
  redirect(`${caminho}?${tipo}=${encodeURIComponent(msg)}`);
}

export async function salvarContingencia(f: FormData) {
  const perfil = await exigirPerfil();
  if (!podeIndicadores(perfil)) redirect("/contingencia");
  const g = (n: string) => String(f.get(n) ?? "").trim();
  const revisado = g("revisado_em");
  const proxima = g("proxima_revisao");
  const simulado = g("simulado_em");
  if (!DATA.test(revisado) || !DATA.test(proxima) || proxima <= revisado) voltar("/contingencia/editar", "erro", "Confira as datas de revisão.");
  if (!g("ponto_encontro")) voltar("/contingencia/editar", "erro", "Informe o ponto de encontro.");
  const cenarios: DadosContingencia["cenarios"] = {};
  for (const c of CENARIOS) cenarios[c.id] = { acoes: g(`cen_${c.id}_acoes`) || c.acoes, responsavel: g(`cen_${c.id}_resp`) };
  const dados: DadosContingencia = {
    ponto_encontro: g("ponto_encontro"),
    abrigo: g("abrigo"),
    coordenador: g("coordenador"),
    substituto: g("substituto"),
    recursos: g("recursos"),
    contatos: lerContatos(g, Number(g("contato_linhas")) || 0),
    cenarios,
    outros_cenarios: g("outros_cenarios"),
  };
  const sb = await supabaseServidor();
  const { error } = await sb.from("plano_contingencia").upsert({
    id: true,
    versao: g("versao") || "1.0",
    dados,
    revisado_em: revisado,
    proxima_revisao: proxima,
    simulado_em: DATA.test(simulado) ? simulado : null,
  });
  if (error) voltar("/contingencia/editar", "erro", error.message);
  revalidatePath("/contingencia");
  voltar("/contingencia", "aviso", "Plano salvo.");
}
