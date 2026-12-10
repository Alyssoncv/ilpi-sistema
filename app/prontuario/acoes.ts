"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirMedicacao } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { lerNumero, SINAIS } from "@/lib/prontuario";

/** A enfermeira ajusta as faixas de alerta do residente. Campo vazio volta ao padrão. */
export async function salvarFaixas(f: FormData) {
  const { perfil, acesso } = await exigirMedicacao();
  const id = String(f.get("residente_id") ?? "");
  const destino = `/prontuario/${id}`;
  if (!acesso.aprovar) redirect(`${destino}?erro=${encodeURIComponent("Só a enfermeira ajusta as faixas.")}`);
  const sb = await supabaseServidor();
  for (const s of SINAIS) {
    const min = lerNumero(String(f.get(`${s.tipo}_min`) ?? ""));
    const max = lerNumero(String(f.get(`${s.tipo}_max`) ?? ""));
    if (Number.isNaN(min) || Number.isNaN(max)) redirect(`${destino}?erro=${encodeURIComponent(`${s.nome}: valor inválido.`)}`);
    if (min === null && max === null) {
      await sb.from("faixas_sinais").delete().eq("residente_id", id).eq("tipo", s.tipo);
      continue;
    }
    const { error } = await sb.from("faixas_sinais").upsert({
      residente_id: id,
      tipo: s.tipo,
      minimo: min,
      maximo: max,
      atualizado_por: perfil.id,
      atualizado_em: new Date().toISOString(),
    });
    if (error) redirect(`${destino}?erro=${encodeURIComponent(error.message)}`);
  }
  revalidatePath(destino);
  redirect(`${destino}?aviso=${encodeURIComponent("Faixas de alerta salvas.")}`);
}
