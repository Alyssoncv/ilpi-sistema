import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { supabaseServidor } from "./supabase/server";
import { acessoMedicacao, CABECALHO_ATIVIDADE, sessaoExpirada } from "./sessao-regras";
export { acessoMedicacao };
import type { Papel, Perfil } from "./tipos";

/** Perfil do usuário logado; manda para o login se não houver sessão ou perfil ativo. */
export async function exigirPerfil(papeis?: Papel[]): Promise<Perfil> {
  const sb = await supabaseServidor();
  const {
    data: { user },
    error: erroLogin,
  } = await sb.auth.getUser();
  if (!user) {
    const semSessao =
      !erroLogin || erroLogin.name === "AuthSessionMissingError" || erroLogin.status === 401 || erroLogin.status === 403;
    // Sem conexão com o Supabase: mostra a tela de erro em vez de deslogar.
    if (!semSessao) throw new Error(`Não foi possível confirmar seu login: ${erroLogin.message}`);
    redirect("/login");
  }
  const { data: perfil, error } = await sb
    .from("perfis")
    .select("*")
    .eq("id", user.id)
    .maybeSingle<Perfil>();
  // Falha de conexão com o banco não é motivo para deslogar: mostra a tela de erro.
  if (error) throw new Error(`Não foi possível carregar seu perfil: ${error.message}`);
  if (!perfil || !perfil.ativo) redirect("/login?erro=inativo");

  const anterior = (await headers()).get(CABECALHO_ATIVIDADE);
  if (sessaoExpirada(perfil.papel, anterior, Date.now())) redirect("/login?erro=expirada");

  if (papeis && !papeis.includes(perfil.papel)) redirect("/");
  return perfil;
}

export const GESTORES: Papel[] = ["admin", "supervisor"];

/** Perfil logado com acesso à medicação; os demais voltam para a tela inicial. */
export async function exigirMedicacao() {
  const perfil = await exigirPerfil();
  const acesso = acessoMedicacao(perfil);
  if (!acesso.ver) redirect("/");
  return { perfil, acesso };
}
