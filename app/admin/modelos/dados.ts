import "server-only";
import { supabaseServidor } from "@/lib/supabase/server";

export async function opcoesDoFormulario() {
  const sb = await supabaseServidor();
  const [{ data: areas }, { data: residentes }, { data: pessoas }] = await Promise.all([
    sb.from("areas").select("id, nome").eq("ativa", true).order("nome"),
    sb.from("residentes").select("id, nome, quarto").eq("ativo", true).order("nome"),
    sb.from("perfis").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  return { areas: areas ?? [], residentes: residentes ?? [], pessoas: pessoas ?? [] };
}
