"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { podeRegistrarNutricao } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { calcularMan, GLOBAL, lerHorarios, TRIAGEM } from "@/lib/nutricao";

function texto(f: FormData, n: string) {
  return String(f.get(n) ?? "").trim();
}
function numero(f: FormData, n: string): number | null {
  const v = texto(f, n).replace(",", ".");
  if (!v) return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}
function voltar(caminho: string, tipo: "aviso" | "erro", msg: string): never {
  const sep = caminho.includes("?") ? "&" : "?";
  redirect(`${caminho}${sep}${tipo}=${encodeURIComponent(msg)}`);
}

async function exigirNutricao() {
  const perfil = await exigirPerfil();
  if (!podeRegistrarNutricao(perfil)) redirect("/");
  return perfil;
}

export async function salvarMan(f: FormData) {
  const eu = await exigirNutricao();
  const residente = texto(f, "residente_id");
  const destino = `/nutricao/${residente}/man`;
  const completa = texto(f, "completa") === "1";
  const respostas: Record<string, number> = {};
  for (const p of [...TRIAGEM, ...(completa ? GLOBAL : [])]) {
    const v = numero(f, `r_${p.id}`);
    if (v !== null) respostas[p.id] = v;
  }
  // Altura pode vir em cm (158) ou em metros (1,58).
  let altura = numero(f, "altura");
  if (altura !== null && altura > 3) altura = altura / 100;
  const entrada = {
    respostas,
    pesoKg: numero(f, "peso"),
    alturaM: altura,
    circBracoCm: numero(f, "cb"),
    circPanturrilhaCm: numero(f, "cp"),
  };
  const r = calcularMan(entrada, completa);
  if (typeof r === "string") voltar(destino + (completa ? "" : "?completa=0"), "erro", r);

  const sb = await supabaseServidor();
  const { error } = await sb.from("avaliacoes_man").insert({
    residente_id: residente,
    avaliado_em: /^\d{4}-\d{2}-\d{2}$/.test(texto(f, "avaliado_em")) ? texto(f, "avaliado_em") : undefined,
    peso_kg: entrada.pesoKg,
    altura_m: entrada.alturaM,
    imc: r.imc,
    circ_braco_cm: entrada.circBracoCm,
    circ_panturrilha_cm: entrada.circPanturrilhaCm,
    respostas: { ...respostas, f: r.f, ...(r.q !== null ? { q: r.q, r: r.r } : {}) },
    pontos_triagem: r.triagem,
    pontos_total: r.total,
    classificacao: r.classificacao,
    observacao: texto(f, "observacao") || null,
    registrado_por: eu.id,
  });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath(`/nutricao/${residente}`);
  voltar(`/nutricao/${residente}`, "aviso", "MAN registrada.");
}

export async function registrarNota(f: FormData) {
  const eu = await exigirNutricao();
  const residente = texto(f, "residente_id");
  const destino = `/nutricao/${residente}`;
  const tipo = texto(f, "tipo") === "estado" ? "estado" : "observacao";
  if (!texto(f, "texto")) voltar(destino, "erro", "Escreva o texto.");
  const sb = await supabaseServidor();
  const { error } = await sb.from("nutricao_registros").insert({ residente_id: residente, tipo, texto: texto(f, "texto"), registrado_por: eu.id });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath(destino);
  voltar(destino, "aviso", tipo === "estado" ? "Estado do idoso registrado." : "Observação registrada.");
}

export async function emitirReceituario(f: FormData) {
  await exigirNutricao();
  const residente = texto(f, "residente_id");
  const destino = `/nutricao/${residente}`;
  const nomes = f.getAll("s_medicamento").map((x) => String(x).trim());
  const suplementos = [];
  for (let i = 0; i < nomes.length; i++) {
    if (!nomes[i]) continue;
    const pega = (n: string) => String(f.getAll(n)[i] ?? "").trim();
    const horarios = lerHorarios(pega("s_horarios"));
    if (!horarios) voltar(destino, "erro", `Horários inválidos para ${nomes[i]}. Use 10:00, 15:00.`);
    if (!pega("s_dose")) voltar(destino, "erro", `Informe a dose de ${nomes[i]}.`);
    suplementos.push({
      medicamento: nomes[i],
      apresentacao: pega("s_apresentacao"),
      dose: pega("s_dose"),
      horarios,
      fim: /^\d{4}-\d{2}-\d{2}$/.test(pega("s_fim")) ? pega("s_fim") : "",
      instrucoes: pega("s_instrucoes"),
    });
  }
  const sb = await supabaseServidor();
  const { data, error } = await sb.rpc("emitir_documento_nutricao", {
    p_residente: residente,
    p_tipo: "receituario",
    p_texto: texto(f, "texto"),
    p_suplementos: suplementos,
  });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath(destino);
  voltar(
    `/nutricao/documento/${data}`,
    "aviso",
    suplementos.length
      ? "Receituário emitido. O suplemento entra na medicação do dia depois que a enfermeira aprovar."
      : "Receituário emitido.",
  );
}

export async function emitirPedidoExame(f: FormData) {
  await exigirNutricao();
  const residente = texto(f, "residente_id");
  const destino = `/nutricao/${residente}`;
  const sb = await supabaseServidor();
  const { data, error } = await sb.rpc("emitir_documento_nutricao", {
    p_residente: residente,
    p_tipo: "pedido_exame",
    p_texto: texto(f, "texto"),
    p_suplementos: null,
  });
  if (error) voltar(destino, "erro", error.message);
  revalidatePath(destino);
  revalidatePath("/consultas");
  voltar(`/nutricao/documento/${data}`, "aviso", "Pedido emitido. Ele aparece em Consultas e exames para alguém marcar.");
}

export async function dispensarPedido(f: FormData) {
  await exigirPerfil(GESTORES);
  const sb = await supabaseServidor();
  const { error } = await sb.rpc("resolver_pedido_exame", { p_pedido: texto(f, "id"), p_consulta: null, p_dispensar: true });
  if (error) voltar("/consultas", "erro", error.message);
  revalidatePath("/consultas");
  voltar("/consultas", "aviso", "Pedido retirado da lista.");
}

export async function salvarInstituicao(f: FormData) {
  await exigirPerfil(["admin"]);
  const sb = await supabaseServidor();
  const { error } = await sb
    .from("config_instituicao")
    .update({
      nome: texto(f, "nome") || "ILPI",
      endereco: texto(f, "endereco") || null,
      telefone: texto(f, "telefone") || null,
      cnpj: texto(f, "cnpj") || null,
      responsavel_tecnico: texto(f, "responsavel_tecnico") || null,
    })
    .eq("id", true);
  if (error) voltar("/admin/configuracoes", "erro", error.message);
  voltar("/admin/configuracoes", "aviso", "Dados da instituição salvos.");
}
