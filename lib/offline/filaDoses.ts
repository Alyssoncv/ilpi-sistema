/**
 * Fila das doses registradas no celular. Igual à fila das tarefas: a dose fica guardada
 * no aparelho e é enviada quando houver internet. O client_id evita registro em dobro.
 */
import { createStore, del, entries, get, set, type UseStore } from "idb-keyval";
import type { ResultadoDose } from "../medicacao";
import { ErroDefinitivo } from "./fila";

export interface DosePendente {
  client_id: string;
  perfil_id: string;
  prescricao_id: string;
  /** Horário previsto (ISO); vazio para "se necessário". */
  previsto_em: string | null;
  resultado: ResultadoDose;
  motivo: string;
  observacao: string;
  administrado_em: string;
  /** Para mostrar na tela enquanto não envia. */
  descricao: string;
  tentativas: number;
  erro_definitivo?: string;
}

export type EnviarDose = (d: DosePendente) => Promise<void>;

let lojaPadrao: UseStore | undefined;
function loja(): UseStore {
  lojaPadrao ??= createStore("ilpi-doses", "doses");
  return lojaPadrao;
}

export async function adicionarDose(d: Omit<DosePendente, "tentativas">): Promise<void> {
  await set(d.client_id, { ...d, tentativas: 0 } satisfies DosePendente, loja());
  avisar();
}

export async function listarDoses(): Promise<DosePendente[]> {
  const todos = await entries<string, DosePendente>(loja());
  return todos.map(([, v]) => v).sort((a, b) => a.administrado_em.localeCompare(b.administrado_em));
}

export async function removerDose(clientId: string): Promise<void> {
  await del(clientId, loja());
  avisar();
}

let emAndamento: Promise<number> | null = null;

/** Envia as doses da pessoa logada. Devolve quantas foram enviadas. */
export function enviarDoses(enviar: EnviarDose, perfilId: string): Promise<number> {
  emAndamento ??= processar(enviar, perfilId).finally(() => {
    emAndamento = null;
  });
  return emAndamento;
}

async function processar(enviar: EnviarDose, perfilId: string): Promise<number> {
  let enviadas = 0;
  for (const d of await listarDoses()) {
    if (d.erro_definitivo || d.perfil_id !== perfilId) continue;
    try {
      await enviar(d);
      await removerDose(d.client_id);
      enviadas++;
    } catch (e) {
      const atual = await get<DosePendente>(d.client_id, loja());
      if (!atual) continue;
      atual.tentativas++;
      if (e instanceof ErroDefinitivo) atual.erro_definitivo = e.message;
      await set(d.client_id, atual, loja());
      avisar();
      if (!(e instanceof ErroDefinitivo)) break; // sem conexão: tenta depois
    }
  }
  return enviadas;
}

const EVENTO = "ilpi-doses-mudou";
function avisar() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO));
}
export function aoMudarDoses(fn: () => void): () => void {
  window.addEventListener(EVENTO, fn);
  return () => window.removeEventListener(EVENTO, fn);
}
