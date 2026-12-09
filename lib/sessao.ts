import "server-only";
import { redirect } from "next/navigation";
import { supabaseServidor } from "./supabase/server";
import type { Papel, Perfil } from "./tipos";

/** Perfil do usuário logado; manda para o login se não houver sessão ou perfil ativo. */
export async function exigirPerfil(papeis?: Papel[]): Promise<Perfil> {
  const sb = await supabaseServidor();
  const {
    data: { user },
  } = await sb.auth.getUser();
  if (!user) redirect("/login");
  const { data: perfil } = await sb
    .from("perfis")
    .select("id, nome, usuario, papel, area_id, turno, ativo")
    .eq("id", user.id)
    .maybeSingle<Perfil>();
  if (!perfil || !perfil.ativo) redirect("/login?erro=inativo");
  if (papeis && !papeis.includes(perfil.papel)) redirect("/");
  return perfil;
}

export const GESTORES: Papel[] = ["admin", "supervisor"];
