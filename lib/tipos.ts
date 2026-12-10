export type Papel = "admin" | "supervisor" | "colaborador";
export type Turno = "diurno" | "noturno";
export type ExigenciaFoto = "nenhuma" | "uma" | "antes_depois";
export type StatusTarefa = "pendente" | "realizada" | "nao_realizada" | "aprovada" | "devolvida";
export type Resultado = "realizada" | "nao_realizada";
export type TipoEvidencia = "unica" | "antes" | "depois";

export interface Perfil {
  id: string;
  nome: string;
  usuario: string;
  papel: Papel;
  area_id: string | null;
  turno: Turno | null;
  ativo: boolean;
  /** Pode registrar doses de medicação (marcado na Equipe). */
  da_medicacao?: boolean;
  /** Enfermeira: aprova receitas e confere medicação. */
  aprova_receitas?: boolean;
  /** Nutricionista: lança e publica o cardápio. */
  nutricionista?: boolean;
  /** CRN, COREN etc., para assinar documentos. */
  registro_profissional?: string | null;
  /** Liberado pela RT para ver os documentos da ILPI. */
  ve_documentos?: boolean;
}

export interface Tarefa {
  id: string;
  titulo: string;
  instrucoes: string | null;
  area_id: string;
  turno: Turno | null;
  residente_id: string | null;
  local: string | null;
  prazo: string;
  tolerancia_min: number;
  exige_foto: ExigenciaFoto;
  status: StatusTarefa;
  residente?: { nome: string; quarto: string | null } | null;
  area?: { nome: string } | null;
}

export const NOMES_STATUS: Record<StatusTarefa, string> = {
  pendente: "Pendente",
  realizada: "Feita, aguardando conferência",
  nao_realizada: "Não realizada",
  aprovada: "Aprovada",
  devolvida: "Devolvida para refazer",
};

export const NOMES_FOTO: Record<ExigenciaFoto, string> = {
  nenhuma: "Sem foto",
  uma: "1 foto",
  antes_depois: "Foto de antes e depois",
};

export const NOMES_TURNO: Record<Turno, string> = { diurno: "Diurno", noturno: "Noturno" };
export const NOMES_PAPEL: Record<Papel, string> = {
  admin: "Administrador",
  supervisor: "Supervisor",
  colaborador: "Colaborador",
};
