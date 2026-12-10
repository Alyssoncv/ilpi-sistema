"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirMedicacao } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";

function texto(f: FormData, n: string) {
  return String(f.get(n) ?? "").trim();
}
function numero(f: FormData, n: string): number | null {
  const t = texto(f, n).replace(",", ".");
  if (!t) return null;
  const v = Number(t);
  return Number.isFinite(v) ? v : NaN;
}
function voltar(f: FormData, tipo: "aviso" | "erro", msg: string): never {
  const destino = texto(f, "voltar") || "/estoque";
  const sep = destino.includes("?") ? "&" : "?";
  redirect(`${destino}${sep}${tipo}=${encodeURIComponent(msg)}`);
}

async function chamar(f: FormData, fn: string, args: Record<string, unknown>, ok: string) {
  await exigirMedicacao();
  const sb = await supabaseServidor();
  const { error } = await sb.rpc(fn, args);
  if (error) voltar(f, "erro", error.message);
  revalidatePath("/estoque", "layout");
  voltar(f, "aviso", ok);
}

export async function ligarEstoque(f: FormData) {
  const item = texto(f, "item");
  const qtd = numero(f, "qtd_por_dose");
  if (Number.isNaN(qtd)) voltar(f, "erro", "Quantidade por dose inválida.");
  await chamar(
    f,
    "ligar_estoque",
    {
      p_prescricao: texto(f, "prescricao"),
      p_item: item && item !== "novo" ? item : null,
      p_nome: texto(f, "nome"),
      p_modo: texto(f, "modo") || "unidade",
      p_qtd_por_dose: qtd,
    },
    "Remédio ligado ao estoque.",
  );
}

export async function movimentar(f: FormData) {
  const qtd = numero(f, "quantidade");
  if (qtd === null || Number.isNaN(qtd)) voltar(f, "erro", "Informe a quantidade.");
  const tipo = texto(f, "tipo");
  await chamar(
    f,
    "movimentar_estoque",
    {
      p_item: texto(f, "item"),
      p_tipo: tipo,
      p_quantidade: qtd,
      p_origem: texto(f, "origem") || null,
      p_lote: texto(f, "lote") || null,
      p_validade: texto(f, "validade") || null,
      p_motivo: texto(f, "motivo") || null,
      p_arquivo: null,
    },
    tipo === "entrada" ? "Entrada registrada." : "Saída registrada.",
  );
}

export async function contar(f: FormData) {
  const qtd = numero(f, "contado");
  if (qtd === null || Number.isNaN(qtd)) voltar(f, "erro", "Informe quanto foi contado.");
  await chamar(f, "contar_estoque", { p_item: texto(f, "item"), p_contado: qtd, p_motivo: texto(f, "motivo") || null }, "Contagem registrada.");
}

export async function abrirFrasco(f: FormData) {
  await chamar(f, "abrir_frasco", { p_item: texto(f, "item") }, "Frasco novo aberto.");
}

export async function encerrarLote(f: FormData) {
  await chamar(f, "encerrar_lote", { p_movimento: texto(f, "movimento"), p_motivo: texto(f, "motivo") }, "Lote retirado da lista de validade.");
}

export async function editarItem(f: FormData) {
  const dias = numero(f, "dias_aviso");
  await chamar(
    f,
    "editar_item_estoque",
    { p_item: texto(f, "item"), p_nome: texto(f, "nome"), p_dias_aviso: dias && !Number.isNaN(dias) ? Math.round(dias) : null, p_ativo: f.get("ativo") === "on" },
    "Item atualizado.",
  );
}
