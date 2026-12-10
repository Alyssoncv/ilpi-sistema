"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { TIPOS_DOCUMENTO } from "@/lib/documentos";
import { exigirPerfil } from "@/lib/sessao";
import { podeIndicadores } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";

const ID = /^[0-9a-f-]{36}$/;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

export type NovoDocumento = {
  tipo: string;
  nome: string;
  numero: string;
  orgao: string;
  emitido_em: string;
  validade: string;
  observacao: string;
  arquivo: string | null;
  renovado_de: string | null;
};

/** Cadastra (ou renova) um documento. O arquivo já foi enviado pelo navegador. */
export async function criarDocumento(d: NovoDocumento): Promise<{ erro?: string }> {
  const eu = await exigirPerfil();
  if (!podeIndicadores(eu)) return { erro: "Só a enfermeira RT ou o administrador cadastra documentos." };
  if (!TIPOS_DOCUMENTO.some((t) => t.id === d.tipo)) return { erro: "Escolha o tipo." };
  if (!d.nome.trim()) return { erro: "Informe o nome do documento." };
  if (d.emitido_em && !DATA.test(d.emitido_em)) return { erro: "Confira a data de emissão." };
  if (d.validade && !DATA.test(d.validade)) return { erro: "Confira a validade." };
  if (d.arquivo && !/^docs\/[0-9a-f-]{36}\.(pdf|jpg)$/.test(d.arquivo)) return { erro: "Arquivo inválido." };
  const sb = await supabaseServidor();
  const { error } = await sb.from("documentos").insert({
    tipo: d.tipo,
    nome: d.nome.trim(),
    numero: d.numero.trim() || null,
    orgao: d.orgao.trim() || null,
    emitido_em: d.emitido_em || null,
    validade: d.validade || null,
    observacao: d.observacao.trim() || null,
    arquivo: d.arquivo,
    renovado_de: d.renovado_de && ID.test(d.renovado_de) ? d.renovado_de : null,
    criado_por: eu.id,
  });
  if (error) return { erro: error.message };
  revalidatePath("/documentos");
  return {};
}

/** Tira da lista um documento que não vale mais (fica no histórico). */
export async function arquivarDocumento(f: FormData) {
  const eu = await exigirPerfil();
  if (!podeIndicadores(eu)) redirect("/documentos");
  const id = String(f.get("id") ?? "");
  if (!ID.test(id)) redirect("/documentos");
  const sb = await supabaseServidor();
  await sb.from("documentos").update({ ativo: false }).eq("id", id);
  revalidatePath("/documentos");
  redirect("/documentos?aviso=" + encodeURIComponent("Documento arquivado."));
}

/** A RT libera ou tira o acesso de alguém da equipe aos documentos. */
export async function liberarAcesso(f: FormData) {
  const eu = await exigirPerfil();
  if (!podeIndicadores(eu)) redirect("/documentos");
  const id = String(f.get("perfil_id") ?? "");
  if (!ID.test(id)) redirect("/documentos");
  const liberar = f.get("liberar") === "sim";
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("liberar_documentos", { p_perfil: id, p_liberar: liberar });
  if (error) redirect("/documentos?erro=" + encodeURIComponent(error.message));
  revalidatePath("/documentos");
  redirect("/documentos?aviso=" + encodeURIComponent(liberar ? "Acesso liberado." : "Acesso retirado.") + "#acesso");
}
