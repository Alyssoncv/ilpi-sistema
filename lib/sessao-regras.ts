import type { Perfil } from "./tipos";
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

/** Regras de acesso à medicação (as mesmas do banco). */
export function acessoMedicacao(p: Perfil) {
  const darDose = p.papel === "admin" || p.papel === "supervisor" || !!p.da_medicacao;
  const aprovar = p.papel === "admin" || !!p.aprova_receitas;
  return { darDose, aprovar, cadastrar: p.papel !== "colaborador" || aprovar, ver: darDose || aprovar };
}


/** Prontuário completo: gestores, enfermeira, quem dá medicação e a nutricionista. Os demais só registram. */
export function veProntuario(p: Perfil): boolean {
  return p.papel !== "colaborador" || acessoMedicacao(p).ver || !!p.nutricionista;
}

/** Quem registra a parte de nutrição (MAN, receituário, pedido de exames). */
export function podeRegistrarNutricao(p: Perfil): boolean {
  return p.papel !== "colaborador" || !!p.nutricionista;
}

/** Ficha de admissão e avaliação de dependência: gestores e a enfermeira/RT (aprova receitas). */
export function podeEditarFicha(p: Perfil): boolean {
  return p.papel !== "colaborador" || !!p.aprova_receitas;
}

/** Indicadores da RDC 502 e eventos sentinela: só o administrador e a enfermeira RT (aprova receitas). */
export function podeIndicadores(p: Perfil): boolean {
  return p.papel === "admin" || !!p.aprova_receitas;
}

/** Documentos da ILPI: RT e administrador sempre; os demais só se a RT liberar. */
export function podeVerDocumentos(p: Perfil): boolean {
  return podeIndicadores(p) || !!p.ve_documentos;
}
