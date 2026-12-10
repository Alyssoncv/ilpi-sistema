/**
 * Fila dos registros de saúde feitos no celular (sinais vitais e anotações do prontuário).
 * Ficam no aparelho até haver internet. O client_id único no banco evita duplicar.
 */
import { createStore, del, entries, get, set, type UseStore } from "idb-keyval";
import { ErroDefinitivo } from "./fila";

export type TabelaSaude =
  | "sinais_vitais"
  | "registros_prontuario"
  | "registros_alimentacao"
  | "registros_hidratacao"
  | "registros_higiene"
  | "registros_decubito";

export interface RegistroSaude {
  client_id: string;
  perfil_id: string;
  tabela: TabelaSaude;
  dados: Record<string, unknown>;
  descricao: string;
  criado_em: string;
  tentativas: number;
  erro_definitivo?: string;
}

export type EnviarSaude = (r: RegistroSaude) => Promise<void>;

let lojaPadrao: UseStore | undefined;
function loja(): UseStore {
  lojaPadrao ??= createStore("ilpi-saude", "registros");
  return lojaPadrao;
}

export async function adicionarSaude(r: Omit<RegistroSaude, "tentativas">): Promise<void> {
  await set(r.client_id, { ...r, tentativas: 0 } satisfies RegistroSaude, loja());
  avisar();
}

export async function listarSaude(): Promise<RegistroSaude[]> {
  const todos = await entries<string, RegistroSaude>(loja());
  return todos.map(([, v]) => v).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
}

export async function removerSaude(clientId: string): Promise<void> {
  await del(clientId, loja());
  avisar();
}

let emAndamento: Promise<number> | null = null;

export function enviarSaude(enviar: EnviarSaude, perfilId: string): Promise<number> {
  emAndamento ??= processar(enviar, perfilId).finally(() => {
    emAndamento = null;
  });
  return emAndamento;
}

async function processar(enviar: EnviarSaude, perfilId: string): Promise<number> {
  let n = 0;
  for (const r of await listarSaude()) {
    if (r.erro_definitivo || r.perfil_id !== perfilId) continue;
    try {
      await enviar(r);
      await removerSaude(r.client_id);
      n++;
    } catch (e) {
      const atual = await get<RegistroSaude>(r.client_id, loja());
      if (!atual) continue;
      atual.tentativas++;
      if (e instanceof ErroDefinitivo) atual.erro_definitivo = e.message;
      await set(r.client_id, atual, loja());
      avisar();
      if (!(e instanceof ErroDefinitivo)) break;
    }
  }
  return n;
}

const EVENTO = "ilpi-saude-mudou";
function avisar() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO));
}
export function aoMudarSaude(fn: () => void): () => void {
  window.addEventListener(EVENTO, fn);
  return () => window.removeEventListener(EVENTO, fn);
}
