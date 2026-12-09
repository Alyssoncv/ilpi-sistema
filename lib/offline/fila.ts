/**
 * Fila de registros feitos no celular. Cada registro (com suas fotos) fica guardado
 * no próprio aparelho, no IndexedDB do app, até ser enviado. Assim a equipe consegue
 * marcar tarefas mesmo onde o Wi-Fi não pega, e nada se perde se a conexão cair.
 *
 * As fotos ficam só no armazenamento interno do app (não na galeria) e são apagadas
 * do aparelho assim que o envio é confirmado.
 */
import { createStore, del, entries, get, set, type UseStore } from "idb-keyval";
import type { Resultado, TipoEvidencia } from "../tipos";

export interface FotoPendente {
  tipo: TipoEvidencia;
  blob: Blob;
}

export interface RegistroPendente {
  client_id: string;
  /** Quem registrou: só é enviado quando essa mesma pessoa estiver logada. */
  perfil_id: string;
  tarefa_id: string;
  titulo: string;
  resultado: Resultado;
  observacao: string;
  executado_em: string;
  fotos: FotoPendente[];
  tentativas: number;
  /** Erro que exige ação de alguém (não adianta tentar de novo). */
  erro_definitivo?: string;
}

export class ErroDefinitivo extends Error {}

export interface Enviador {
  /** Envia uma foto. Deve ignorar "arquivo já existe" (envio anterior interrompido). */
  enviarFoto(caminho: string, blob: Blob): Promise<void>;
  registrar(r: {
    client_id: string;
    tarefa_id: string;
    resultado: Resultado;
    observacao: string;
    executado_em: string;
    fotos: { caminho: string; tipo: TipoEvidencia }[];
  }): Promise<void>;
}

let lojaPadrao: UseStore | undefined;
function loja(): UseStore {
  lojaPadrao ??= createStore("ilpi-fila", "registros");
  return lojaPadrao;
}

export function caminhoFoto(tarefaId: string, clientId: string, tipo: TipoEvidencia): string {
  return `${tarefaId}/${clientId}-${tipo}.jpg`;
}

export async function adicionar(r: Omit<RegistroPendente, "tentativas">): Promise<void> {
  await set(r.client_id, { ...r, tentativas: 0 } satisfies RegistroPendente, loja());
  avisarMudanca();
}

export async function listar(): Promise<RegistroPendente[]> {
  const todos = await entries<string, RegistroPendente>(loja());
  return todos.map(([, v]) => v).sort((a, b) => a.executado_em.localeCompare(b.executado_em));
}

export async function remover(clientId: string): Promise<void> {
  await del(clientId, loja());
  avisarMudanca();
}

/** Tarefas que já têm registro esperando envio (para mostrar como feitas na lista). */
export async function tarefasNaFila(perfilId: string): Promise<Set<string>> {
  return new Set((await listar()).filter((r) => r.perfil_id === perfilId).map((r) => r.tarefa_id));
}

let emAndamento: Promise<ResultadoEnvio> | null = null;

export interface ResultadoEnvio {
  enviados: number;
  pendentes: number;
  comErro: number;
}

/** Envia tudo o que estiver na fila. Chamadas simultâneas reaproveitam o mesmo envio. */
export function processar(enviador: Enviador, perfilId: string): Promise<ResultadoEnvio> {
  emAndamento ??= processarFila(enviador, perfilId).finally(() => {
    emAndamento = null;
  });
  return emAndamento;
}

async function processarFila(enviador: Enviador, perfilId: string): Promise<ResultadoEnvio> {
  let enviados = 0;
  for (const r of await listar()) {
    if (r.erro_definitivo || r.perfil_id !== perfilId) continue;
    try {
      const fotos = [];
      for (const f of r.fotos) {
        const caminho = caminhoFoto(r.tarefa_id, r.client_id, f.tipo);
        await enviador.enviarFoto(caminho, f.blob);
        fotos.push({ caminho, tipo: f.tipo });
      }
      await enviador.registrar({
        client_id: r.client_id,
        tarefa_id: r.tarefa_id,
        resultado: r.resultado,
        observacao: r.observacao,
        executado_em: r.executado_em,
        fotos,
      });
      await remover(r.client_id);
      enviados++;
    } catch (e) {
      const atual = await get<RegistroPendente>(r.client_id, loja());
      if (!atual) continue;
      atual.tentativas++;
      if (e instanceof ErroDefinitivo) atual.erro_definitivo = e.message;
      await set(r.client_id, atual, loja());
      avisarMudanca();
      // Sem conexão: não adianta tentar os próximos agora.
      if (!(e instanceof ErroDefinitivo)) break;
    }
  }
  const resto = (await listar()).filter((r) => r.perfil_id === perfilId);
  return {
    enviados,
    pendentes: resto.filter((r) => !r.erro_definitivo).length,
    comErro: resto.filter((r) => r.erro_definitivo).length,
  };
}

const EVENTO = "ilpi-fila-mudou";
function avisarMudanca() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENTO));
}
export function aoMudar(fn: () => void): () => void {
  window.addEventListener(EVENTO, fn);
  return () => window.removeEventListener(EVENTO, fn);
}
