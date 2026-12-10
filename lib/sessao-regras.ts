/** Regras de duração da sessão, separadas para poderem ser testadas. */
export const COOKIE_ATIVIDADE = "ilpi_atividade";
export const CABECALHO_ATIVIDADE = "x-ilpi-atividade-anterior";
/** Gestores (admin e supervisor) precisam entrar de novo após 12 horas sem usar o sistema. */
export const LIMITE_INATIVIDADE_GESTOR_MS = 12 * 60 * 60 * 1000;

export function sessaoExpirada(papel: string, ultimaAtividade: string | null, agora: number): boolean {
  if (papel === "colaborador") return false; // equipe fica logada até tocar em "Sair"
  const t = Number(ultimaAtividade);
  if (!ultimaAtividade || !Number.isFinite(t)) return false;
  return agora - t > LIMITE_INATIVIDADE_GESTOR_MS;
}
