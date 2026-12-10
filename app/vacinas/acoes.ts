"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { VACINAS } from "@/lib/vacinas";
import { diaLocal } from "@/lib/tarefas";

const ID = /^[0-9a-f-]{36}$/;
function voltar(caminho: string, tipo: "aviso" | "erro", msg: string): never {
  redirect(`${caminho}${caminho.includes("?") ? "&" : "?"}${tipo}=${encodeURIComponent(msg)}`);
}
async function exigir() {
  const perfil = await exigirPerfil();
  if (!podeEditarFicha(perfil)) redirect("/vacinas");
  return perfil;
}

export async function registrarVacina(f: FormData) {
  const eu = await exigir();
  const id = String(f.get("residente_id") ?? "");
  if (!ID.test(id)) redirect("/vacinas");
  const destino = `/vacinas/${id}`;
  const t = (n: string) => String(f.get(n) ?? "").trim() || null;
  const vacina = t("vacina");
  if (!VACINAS.some((v) => v.id === vacina)) voltar(destino, "erro", "Escolha a vacina.");
  const situacao = ["aplicada", "recusa", "contraindicacao"].includes(t("situacao") ?? "") ? t("situacao") : "aplicada";
  const data = t("data");
  if (!data || !/^\d{4}-\d{2}-\d{2}$/.test(data)) voltar(destino, "erro", "Informe a data.");
  if (vacina === "outra" && !t("outra_nome")) voltar(destino, "erro", "Informe o nome da vacina.");
  const sb = await supabaseServidor();
  const { error } = await sb.from("vacinas_registros").insert({
    residente_id: id,
    vacina,
    outra_nome: vacina === "outra" ? t("outra_nome") : null,
    situacao,
    data,
    dose: t("dose"),
    lote: t("lote"),
    local: t("local"),
    observacao: t("observacao"),
    registrado_por: eu.id,
  });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath(destino);
  revalidatePath("/vacinas");
  voltar(destino, "aviso", "Vacina registrada.");
}

export async function apagarVacina(f: FormData) {
  await exigir();
  const id = String(f.get("residente_id") ?? "");
  const reg = String(f.get("registro_id") ?? "");
  if (!ID.test(id) || !ID.test(reg)) redirect("/vacinas");
  const sb = await supabaseServidor();
  const { error, count } = await sb.from("vacinas_registros").delete({ count: "exact" }).eq("id", reg);
  if (error || !count) voltar(`/vacinas/${id}`, "erro", error?.message ?? "Só quem lançou pode apagar, e só nas primeiras 24 horas.");
  revalidatePath(`/vacinas/${id}`);
  voltar(`/vacinas/${id}`, "aviso", "Lançamento apagado.");
}

export async function conferirCaderneta(f: FormData) {
  await exigir();
  const id = String(f.get("residente_id") ?? "");
  if (!ID.test(id)) redirect("/vacinas");
  const sb = await supabaseServidor();
  const { error } = await sb.from("vacinas_caderneta").upsert({ residente_id: id, conferida_em: diaLocal(new Date()) });
  if (error) voltar(`/vacinas/${id}`, "erro", error.message);
  revalidatePath(`/vacinas/${id}`);
  revalidatePath("/vacinas");
  voltar(`/vacinas/${id}`, "aviso", "Caderneta marcada como conferida hoje.");
}
