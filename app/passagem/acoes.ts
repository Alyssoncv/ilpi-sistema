"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";

function destino(dia: string, turno: string, tipo: "aviso" | "erro", msg: string): never {
  redirect(`/passagem?dia=${dia}&turno=${turno}&${tipo}=${encodeURIComponent(msg)}`);
}

function ler(f: FormData) {
  const dia = String(f.get("dia") ?? "");
  const turno = String(f.get("turno") ?? "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || !["diurno", "noturno"].includes(turno)) redirect("/passagem");
  return { dia, turno };
}

export async function adicionarNota(f: FormData) {
  const eu = await exigirPerfil();
  const { dia, turno } = ler(f);
  const texto = String(f.get("texto") ?? "").trim();
  if (!texto) destino(dia, turno, "erro", "Escreva a observação.");
  const sb = await supabaseServidor();
  const { error } = await sb.from("passagem_notas").insert({ dia, turno, texto, registrado_por: eu.id });
  if (error) destino(dia, turno, "erro", error.message);
  revalidatePath("/passagem");
  destino(dia, turno, "aviso", "Observação adicionada à passagem.");
}

export async function confirmarLeitura(f: FormData) {
  const eu = await exigirPerfil();
  const { dia, turno } = ler(f);
  const sb = await supabaseServidor();
  const { error } = await sb.from("passagem_leituras").insert({ dia, turno, perfil_id: eu.id });
  if (error && error.code !== "23505") destino(dia, turno, "erro", error.message);
  revalidatePath("/passagem");
  destino(dia, turno, "aviso", "Leitura confirmada. Bom plantão!");
}
