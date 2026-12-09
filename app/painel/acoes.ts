"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";

export async function conferir(formData: FormData) {
  await exigirPerfil(GESTORES);
  const id = String(formData.get("tarefa_id"));
  const decisao = String(formData.get("decisao"));
  const comentario = String(formData.get("comentario") ?? "");
  const voltar = String(formData.get("voltar") || "/painel");
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("conferir_tarefa", {
    p_tarefa_id: id,
    p_decisao: decisao,
    p_comentario: comentario,
  });
  if (error) redirect(`/painel/tarefa/${id}?erro=${encodeURIComponent(error.message)}`);
  revalidatePath("/painel");
  redirect(voltar);
}

export async function gerarTarefas(formData: FormData) {
  await exigirPerfil(GESTORES);
  const dia = String(formData.get("dia"));
  const sb = await supabaseServidor();
  const { data, error } = await sb.rpc("gerar_tarefas", { p_dia: dia });
  const msg = error ? `Erro: ${error.message}` : `${data ?? 0} tarefa(s) criada(s) para ${dia.split("-").reverse().join("/")}`;
  redirect(`/painel?dia=${dia}&aviso=${encodeURIComponent(msg)}`);
}
