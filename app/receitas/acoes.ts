"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirMedicacao } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { lerHorarios } from "@/lib/medicacao";

function texto(f: FormData, n: string) {
  return String(f.get(n) ?? "").trim();
}
function voltar(caminho: string, tipo: "aviso" | "erro", msg: string): never {
  const sep = caminho.includes("?") ? "&" : "?";
  redirect(`${caminho}${sep}${tipo}=${encodeURIComponent(msg)}`);
}

export interface ItemReceita {
  medicamento: string;
  apresentacao: string;
  dose: string;
  via: string;
  horarios: string;
  se_necessario: boolean;
  indicacao: string;
  inicio: string;
  fim: string;
  controle: string;
  instrucoes: string;
}

export interface NovaReceita {
  residente_id: string;
  medico: string;
  crm: string;
  data_receita: string;
  consulta_id: string;
  observacoes: string;
  arquivos: string[];
  itens: ItemReceita[];
}

/** Cadastra a receita e seus remédios. Todos ficam aguardando a aprovação da enfermeira. */
export async function salvarReceita(r: NovaReceita): Promise<{ erro: string | null }> {
  const { perfil, acesso } = await exigirMedicacao();
  if (!acesso.cadastrar) return { erro: "Sem permissão para cadastrar receitas." };
  if (!r.itens.length) return { erro: "Inclua pelo menos um remédio." };
  if (r.arquivos.some((a) => !a.startsWith(`receitas/${r.residente_id}/`))) return { erro: "Arquivo inválido." };

  const linhas = [];
  for (const [i, it] of r.itens.entries()) {
    const n = `Remédio ${i + 1}`;
    if (!it.medicamento.trim()) return { erro: `${n}: informe o nome.` };
    if (!it.dose.trim()) return { erro: `${n}: informe a dose (ex.: 1 comprimido).` };
    const horarios = lerHorarios(it.horarios);
    if (horarios === null) return { erro: `${n}: horários inválidos. Use por exemplo 08:00, 20:00.` };
    if (!it.se_necessario && horarios.length === 0) return { erro: `${n}: informe os horários ou marque "se necessário".` };
    if (it.se_necessario && !it.indicacao.trim()) return { erro: `${n}: informe quando dar (ex.: dor, febre).` };
    if (it.fim && it.inicio && it.fim < it.inicio) return { erro: `${n}: a data de fim é antes do início.` };
    linhas.push({
      residente_id: r.residente_id,
      medicamento: it.medicamento.trim(),
      apresentacao: it.apresentacao.trim() || null,
      dose: it.dose.trim(),
      via: it.via || "oral",
      horarios: it.se_necessario ? [] : horarios,
      se_necessario: it.se_necessario,
      indicacao: it.indicacao.trim() || null,
      inicio: it.inicio || undefined,
      fim: it.fim || null,
      controle: it.controle || "nenhum",
      instrucoes: it.instrucoes.trim() || null,
      criado_por: perfil.id,
    });
  }

  const sb = await supabaseServidor();
  const id = crypto.randomUUID();
  const { error } = await sb.from("receitas").insert({
    id,
    residente_id: r.residente_id,
    medico: r.medico.trim() || null,
    crm: r.crm.trim() || null,
    data_receita: r.data_receita || null,
    consulta_id: r.consulta_id || null,
    observacoes: r.observacoes.trim() || null,
    arquivos: r.arquivos,
    criado_por: perfil.id,
  });
  if (error) return { erro: error.message };
  const { error: e2 } = await sb.from("prescricoes").insert(linhas.map((l) => ({ ...l, receita_id: id })));
  if (e2) return { erro: `A receita foi salva, mas os remédios não: ${e2.message}` };
  revalidatePath(`/receitas/${r.residente_id}`);
  revalidatePath("/receitas");
  return { erro: null };
}

export async function aprovarPrescricao(f: FormData) {
  await exigirMedicacao();
  const destino = texto(f, "voltar") || "/receitas";
  const sb = await supabaseServidor();
  const ids = f.getAll("id").map(String);
  for (const id of ids) {
    const { error } = await sb.rpc("aprovar_prescricao", { p_id: id });
    if (error) voltar(destino, "erro", error.message);
  }
  revalidatePath("/receitas", "layout");
  voltar(destino, "aviso", ids.length > 1 ? `${ids.length} remédios aprovados.` : "Remédio aprovado.");
}

export async function recusarPrescricao(f: FormData) {
  await exigirMedicacao();
  const destino = texto(f, "voltar") || "/receitas";
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("recusar_prescricao", { p_id: texto(f, "id"), p_motivo: texto(f, "motivo") });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath("/receitas", "layout");
  voltar(destino, "aviso", "Remédio recusado.");
}

export async function suspenderPrescricao(f: FormData) {
  await exigirMedicacao();
  const destino = texto(f, "voltar") || "/receitas";
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("suspender_prescricao", { p_id: texto(f, "id"), p_motivo: texto(f, "motivo") });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath("/receitas", "layout");
  voltar(destino, "aviso", "Remédio suspenso. Ele sai da medicação a partir de agora.");
}
