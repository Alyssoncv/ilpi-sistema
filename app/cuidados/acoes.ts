"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { ENGAJAMENTO, TIPOS_ATIVIDADE } from "@/lib/cuidados";

const ID = /^[0-9a-f-]{36}$/;
function voltar(caminho: string, tipo: "aviso" | "erro", msg: string): never {
  redirect(`${caminho}${caminho.includes("?") ? "&" : "?"}${tipo}=${encodeURIComponent(msg)}`);
}
async function exigirEnfermagem() {
  const perfil = await exigirPerfil();
  if (!podeEditarFicha(perfil)) redirect("/cuidados");
  return perfil;
}

/** Meta de água e indicação de mudança de decúbito (enfermeira). */
export async function salvarMetas(f: FormData) {
  await exigirEnfermagem();
  const id = String(f.get("residente_id") ?? "");
  if (!ID.test(id)) redirect("/cuidados");
  const destino = `/cuidados/${id}`;
  const meta = Number(f.get("meta_agua_ml"));
  if (!Number.isInteger(meta) || meta < 300 || meta > 4000) voltar(destino, "erro", "Meta de água entre 300 e 4.000 mL.");
  const horas = Number(f.get("decubito_horas") || 0);
  const sb = await supabaseServidor();
  const { error } = await sb.from("metas_cuidado").upsert({ residente_id: id, meta_agua_ml: meta, decubito_horas: horas >= 1 && horas <= 6 ? horas : null });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath(destino);
  revalidatePath("/cuidados");
  voltar(destino, "aviso", "Metas salvas.");
}

export async function salvarAtividade(f: FormData) {
  const eu = await exigirEnfermagem();
  const destino = "/cuidados/atividades";
  const titulo = String(f.get("titulo") ?? "").trim();
  const tipo = String(f.get("tipo") ?? "");
  const quando = String(f.get("realizada_em") ?? "");
  if (!titulo) voltar(`${destino}?nova=1`, "erro", "Informe a atividade.");
  if (!TIPOS_ATIVIDADE.some(([t]) => t === tipo)) voltar(`${destino}?nova=1`, "erro", "Escolha o tipo.");
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(quando)) voltar(`${destino}?nova=1`, "erro", "Informe data e hora.");
  const participacoes = f
    .getAll("residente_id")
    .map(String)
    .filter((r) => ID.test(r))
    .map((r) => {
      const p = String(f.get(`p_${r}`) ?? "");
      const eng = String(f.get(`e_${r}`) ?? "");
      return {
        residente_id: r,
        participou: p === "sim",
        presente: p === "sim" || p === "nao",
        motivo: String(f.get(`m_${r}`) ?? "").trim() || null,
        engajamento: p === "sim" && ENGAJAMENTO.some(([e]) => e === eng) ? eng : null,
      };
    })
    .filter((p) => p.presente);
  if (!participacoes.length) voltar(`${destino}?nova=1`, "erro", "Marque pelo menos um residente (participou ou não quis).");

  const sb = await supabaseServidor();
  const { data: ativ, error } = await sb
    .from("atividades")
    .insert({ titulo, tipo, realizada_em: new Date(`${quando}:00-03:00`).toISOString(), observacao: String(f.get("observacao") ?? "").trim() || null, registrado_por: eu.id })
    .select("id")
    .single();
  if (error || !ativ) voltar(destino, "erro", error?.message ?? "Não foi possível salvar.");
  const { error: e2 } = await sb.from("atividade_participacoes").insert(
    participacoes.map(({ presente: _, ...p }) => ({ ...p, atividade_id: ativ.id })),
  );
  if (e2) voltar(destino, "erro", e2.message);
  revalidatePath(destino);
  voltar(destino, "aviso", `${titulo} salva com ${participacoes.filter((p) => p.participou).length} participante(s).`);
}
