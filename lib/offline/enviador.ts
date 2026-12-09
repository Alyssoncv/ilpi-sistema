"use client";
import { supabaseNavegador } from "../supabase/client";
import { ErroDefinitivo, type Enviador } from "./fila";

// Erros do banco que não se resolvem tentando de novo (regra de negócio ou permissão).
const CODIGOS_DEFINITIVOS = new Set(["P0001", "42501", "23514", "22P02", "23503"]);

export const enviadorSupabase: Enviador = {
  async enviarFoto(caminho, blob) {
    const { error } = await supabaseNavegador()
      .storage.from("evidencias")
      .upload(caminho, blob, { contentType: "image/jpeg", upsert: false });
    if (!error) return;
    const e = error as { statusCode?: string | number; status?: number; message: string };
    const status = Number(e.status ?? e.statusCode);
    // Já enviada numa tentativa anterior que caiu no meio.
    if (status === 409 || /exists|duplicate/i.test(e.message)) return;
    // Sessão expirada se resolve sozinha quando o app renovar o login.
    if (status === 401 || /jwt|token/i.test(e.message)) throw new Error(e.message);
    if (status >= 400 && status < 500) throw new ErroDefinitivo(`Foto recusada: ${e.message}`);
    throw new Error(e.message);
  },
  async registrar(r) {
    const { error } = await supabaseNavegador().rpc("registrar_execucao", {
      p_client_id: r.client_id,
      p_tarefa_id: r.tarefa_id,
      p_resultado: r.resultado,
      p_observacao: r.observacao,
      p_fotos: r.fotos,
      p_executado_em: r.executado_em,
    });
    if (!error) return;
    if (CODIGOS_DEFINITIVOS.has(error.code)) throw new ErroDefinitivo(error.message);
    throw new Error(error.message);
  },
};
