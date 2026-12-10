"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { COMUNICACOES, INDICADORES, mesDaUrl } from "@/lib/indicadores";
import { exigirPerfil } from "@/lib/sessao";
import { podeIndicadores } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";

const ID = /^[0-9a-f-]{36}$/;
function voltar(caminho: string, tipo: "aviso" | "erro", msg: string): never {
  redirect(`${caminho}${caminho.includes("?") ? "&" : "?"}${tipo}=${encodeURIComponent(msg)}`);
}
async function exigir() {
  const perfil = await exigirPerfil();
  if (!podeIndicadores(perfil)) redirect("/");
  return perfil;
}
const texto = (f: FormData, n: string) => String(f.get(n) ?? "").trim() || null;
const numero = (f: FormData, n: string) => {
  const v = Number(String(f.get(n) ?? "").trim());
  return Number.isInteger(v) && v >= 0 && v < 10000 ? v : null;
};

/** Fecha (ou corrige) o mês com os números conferidos pela enfermeira (FORM-01). */
export async function fecharMes(f: FormData) {
  const eu = await exigir();
  const url = String(f.get("mes") ?? "");
  const mes = mesDaUrl(url);
  if (!mes) redirect("/indicadores");
  const destino = `/indicadores/${url}`;
  const linha: Record<string, unknown> = { mes, fechado_por: eu.id, fechado_em: new Date().toISOString() };
  const dia15 = numero(f, "residentes_dia15");
  if (dia15 === null || dia15 === 0) voltar(destino, "erro", "Informe quantos residentes havia no dia 15.");
  linha.residentes_dia15 = dia15;
  for (const i of INDICADORES) {
    const n = numero(f, i.campo);
    if (n === null) voltar(destino, "erro", `Confira o número de “${i.nome}”.`);
    linha[i.campo] = n;
  }
  const notif = texto(f, "todos_notificados");
  linha.todos_notificados = notif === "sim" ? true : notif === "nao" ? false : null;
  linha.observacao = texto(f, "observacao");
  const sb = await supabaseServidor();
  const { error } = await sb.from("indicadores_mensais").upsert(linha);
  if (error) voltar(destino, "erro", error.message);
  revalidatePath("/indicadores");
  revalidatePath(destino);
  voltar(destino, "aviso", "Mês fechado. Agora lance os números no sistema estadual e anote o protocolo.");
}

/** Anota o lançamento no sistema estadual (data, quem e protocolo). */
export async function registrarEnvio(f: FormData) {
  await exigir();
  const url = String(f.get("mes") ?? "");
  const mes = mesDaUrl(url);
  if (!mes) redirect("/indicadores");
  const destino = `/indicadores/${url}`;
  const enviado = texto(f, "enviado_em");
  if (!enviado || !/^\d{4}-\d{2}-\d{2}$/.test(enviado)) voltar(destino, "erro", "Informe a data do lançamento.");
  const sb = await supabaseServidor();
  const { error } = await sb
    .from("indicadores_mensais")
    .update({ enviado_em: enviado, enviado_por: texto(f, "enviado_por"), protocolo: texto(f, "protocolo") })
    .eq("mes", mes);
  if (error) voltar(destino, "erro", error.message);
  revalidatePath("/indicadores");
  voltar(destino, "aviso", "Lançamento anotado.");
}

/** Completa a notificação do evento sentinela (FORM-02). */
export async function salvarSentinela(f: FormData) {
  await exigir();
  const id = String(f.get("id") ?? "");
  if (!ID.test(id)) redirect("/indicadores");
  const destino = `/indicadores/sentinela/${id}`;
  const enc = texto(f, "encaminhamento");
  const comunicacoes: Record<string, { quando: string | null; meio: string | null; quem: string | null }> = {};
  for (const c of COMUNICACOES) {
    const quando = texto(f, `${c.chave}_quando`);
    const meio = texto(f, `${c.chave}_meio`);
    const quem = texto(f, `${c.chave}_quem`);
    if (quando || meio || quem) comunicacoes[c.chave] = { quando, meio, quem };
  }
  const sb = await supabaseServidor();
  const { error } = await sb
    .from("eventos_sentinela")
    .update({
      local: texto(f, "local"),
      testemunha: texto(f, "testemunha"),
      descricao: texto(f, "descricao"),
      lesoes: texto(f, "lesoes"),
      conduta: texto(f, "conduta"),
      encaminhamento: enc && ["nao_houve", "samu", "remocao"].includes(enc) ? enc : null,
      remocao_destino: enc === "remocao" ? texto(f, "remocao_destino") : null,
      comunicacoes,
      medidas: texto(f, "medidas"),
    })
    .eq("id", id);
  if (error) voltar(destino, "erro", error.message);
  revalidatePath("/indicadores");
  voltar(destino, "aviso", "Notificação salva.");
}
