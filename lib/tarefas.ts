import type { ExigenciaFoto, Tarefa, TipoEvidencia } from "./tipos";

export const FUSO = "America/Sao_Paulo";

export type Situacao = "atrasada" | "agora" | "mais_tarde" | "concluida" | "devolvida";

/** Em que situação a tarefa está para quem precisa executá-la. */
export function situacao(t: Pick<Tarefa, "prazo" | "tolerancia_min" | "status">, agora: Date): Situacao {
  if (t.status === "devolvida") return "devolvida";
  if (t.status !== "pendente") return "concluida";
  const prazo = new Date(t.prazo).getTime();
  const limite = prazo + t.tolerancia_min * 60_000;
  if (agora.getTime() > limite) return "atrasada";
  // "Agora": a partir de 1 hora antes do horário até o fim da tolerância.
  if (agora.getTime() >= prazo - 60 * 60_000) return "agora";
  return "mais_tarde";
}

const ORDEM: Situacao[] = ["devolvida", "atrasada", "agora", "mais_tarde", "concluida"];

export function agruparPorSituacao<T extends Pick<Tarefa, "prazo" | "tolerancia_min" | "status">>(
  tarefas: T[],
  agora: Date,
): { situacao: Situacao; tarefas: T[] }[] {
  const grupos = new Map<Situacao, T[]>();
  for (const t of tarefas) {
    const s = situacao(t, agora);
    grupos.set(s, [...(grupos.get(s) ?? []), t]);
  }
  return ORDEM.filter((s) => grupos.has(s)).map((s) => ({
    situacao: s,
    tarefas: grupos.get(s)!.sort((a, b) => a.prazo.localeCompare(b.prazo)),
  }));
}

export const TITULOS_SITUACAO: Record<Situacao, string> = {
  devolvida: "Devolvidas para refazer",
  atrasada: "Atrasadas",
  agora: "Para agora",
  mais_tarde: "Mais tarde",
  concluida: "Feitas",
};

/** Data (AAAA-MM-DD) do dia em São Paulo para um instante. */
export function diaLocal(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(d);
}

/** Início e fim (UTC, ISO) de um dia local de São Paulo. Brasil não tem horário de verão desde 2019. */
export function limitesDoDia(dia: string): { inicio: string; fim: string } {
  const inicio = new Date(`${dia}T00:00:00-03:00`);
  const fim = new Date(inicio.getTime() + 24 * 60 * 60_000);
  return { inicio: inicio.toISOString(), fim: fim.toISOString() };
}

export function horaLocal(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso),
  );
}

/** "quarta-feira, 9 de dezembro" -> "Quarta-feira, 9 de dezembro" (só a primeira letra). */
export function primeiraMaiuscula(texto: string): string {
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function dataHoraLocal(iso: string): string {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: FUSO,
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** Quais fotos a tarefa pede, na ordem em que o app deve pedir. */
export function fotosNecessarias(exige: ExigenciaFoto): TipoEvidencia[] {
  if (exige === "uma") return ["unica"];
  if (exige === "antes_depois") return ["antes", "depois"];
  return [];
}

/** Valida o registro antes de entrar na fila; devolve a mensagem de erro ou null. */
export function validarRegistro(
  exige: ExigenciaFoto,
  resultado: "realizada" | "nao_realizada",
  fotos: TipoEvidencia[],
  observacao: string,
): string | null {
  if (resultado === "nao_realizada") {
    return observacao.trim() ? null : "Escreva o motivo de não ter realizado.";
  }
  for (const tipo of fotosNecessarias(exige)) {
    if (!fotos.includes(tipo)) {
      return tipo === "antes" ? "Falta a foto de antes." : tipo === "depois" ? "Falta a foto de depois." : "Falta a foto.";
    }
  }
  return null;
}

export const DIAS_SEMANA = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function usuarioParaEmail(usuario: string, dominio: string): string {
  return `${usuario.trim().toLowerCase()}@${dominio}`;
}

export function usuarioValido(usuario: string): boolean {
  return /^[a-z0-9._-]{3,40}$/.test(usuario);
}
