import * as webpush from "web-push";
import { timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/server";
import { horaLocal } from "@/lib/tarefas";
import { chavesVapid } from "@/lib/vapid";

export const dynamic = "force-dynamic";

function autorizado(req: Request): boolean {
  const esperado = process.env.CHAVE_ALERTAS ?? "";
  const recebido = req.headers.get("x-chave-alertas") ?? "";
  if (!esperado || recebido.length !== esperado.length) return false;
  return timingSafeEqual(Buffer.from(recebido), Buffer.from(esperado));
}

/**
 * Chamado a cada minuto pelo agendador do Supabase. Envia notificação para quem
 * precisa fazer uma tarefa com alerta cujo horário chegou.
 */
export async function POST(req: Request) {
  if (!autorizado(req)) return Response.json({ erro: "não autorizado" }, { status: 401 });
  const chaves = chavesVapid();
  if (!chaves) return Response.json({ erro: "CHAVE_ALERTAS não configurada" }, { status: 503 });
  const site = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  webpush.setVapidDetails(site ? `https://${site}` : "mailto:alertas@ilpi.invalid", chaves.publica, chaves.privada);

  const sb = supabaseAdmin();
  const { data: pendentes, error } = await sb.rpc("alertas_pendentes");
  if (error) return Response.json({ erro: error.message }, { status: 500 });
  const lista = (pendentes ?? []) as { tarefa_id: string; titulo: string; instrucoes: string | null; prazo: string; perfil_id: string }[];
  // Saúde: sinal fora da faixa e intercorrência (só existe depois da migração do prontuário).
  const { data: saudeBruta } = await sb.rpc("alertas_saude_pendentes");
  const saude = (saudeBruta ?? []) as { origem: "sinal" | "registro"; registro_id: string; residente_id: string; titulo: string; corpo: string; perfil_id: string }[];
  // Cardápio da próxima semana não publicado (quarta a partir das 18h).
  const { data: cardapioBruto } = await sb.rpc("aviso_cardapio_pendente");
  const cardapio = (cardapioBruto ?? []) as { semana: string; perfil_id: string }[];
  // MAN vencida: um aviso por dia para a nutricionista.
  const { data: manBruto } = await sb.rpc("aviso_man_pendente");
  const man = (manBruto ?? []) as { dia: string; qtd: number; perfil_id: string }[];
  // Estoque: contagem de controlados que não bateu com o sistema.
  const { data: estoqueBruto } = await sb.rpc("alertas_estoque_pendentes");
  const estoque = (estoqueBruto ?? []) as { movimento_id: string; residente_id: string; titulo: string; corpo: string; perfil_id: string }[];
  // Cuidados: aceitação abaixo de 50% (nutricionista) e água abaixo da meta às 18h (enfermeira).
  const { data: cuidadosBruto } = await sb.rpc("alertas_cuidados_pendentes");
  const cuidadosSo = (cuidadosBruto ?? []) as { chave: string; titulo: string; corpo: string; url: string; perfil_id: string }[];
  // Indicadores RDC 502: evento sentinela (na hora) e mês sem fechar (dias 1 e 8), para a enfermeira RT e o admin.
  const { data: indBruto } = await sb.rpc("alertas_indicadores_pendentes");
  const indicadores = (indBruto ?? []) as typeof cuidadosSo;
  // Documentos da ILPI: vence em 30 dias ou venceu.
  const { data: docBruto } = await sb.rpc("alertas_documentos_pendentes");
  const documentos = (docBruto ?? []) as typeof cuidadosSo;
  const cuidados = [...cuidadosSo, ...indicadores, ...documentos];
  if (!lista.length && !saude.length && !cardapio.length && !man.length && !estoque.length && !cuidados.length) return Response.json({ tarefas: 0, saude: 0, enviados: 0 });

  const perfis = [...new Set([...lista.map((p) => p.perfil_id), ...saude.map((s) => s.perfil_id), ...cardapio.map((c) => c.perfil_id), ...man.map((m) => m.perfil_id), ...estoque.map((e) => e.perfil_id), ...cuidados.map((c) => c.perfil_id)])];
  const { data: inscricoes } = await sb.from("push_inscricoes").select("id, perfil_id, endpoint, p256dh, auth").in("perfil_id", perfis);

  let enviados = 0;
  const vencidas: string[] = [];
  for (const item of lista) {
    const corpo = JSON.stringify({
      titulo: item.titulo,
      corpo: `Até ${horaLocal(item.prazo)}. ${item.instrucoes ?? ""}`.trim(),
      url: `/tarefas?t=${item.tarefa_id}`,
      tag: item.tarefa_id,
    });
    for (const i of (inscricoes ?? []).filter((x) => x.perfil_id === item.perfil_id)) {
      try {
        await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, corpo, { TTL: 900 });
        enviados++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) vencidas.push(i.id); // celular desinstalou ou bloqueou
      }
    }
  }
  for (const item of saude) {
    const corpo = JSON.stringify({ titulo: item.titulo, corpo: item.corpo, url: `/prontuario/${item.residente_id}`, tag: item.registro_id });
    for (const i of (inscricoes ?? []).filter((x) => x.perfil_id === item.perfil_id)) {
      try {
        await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, corpo, { TTL: 3600 });
        enviados++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) vencidas.push(i.id);
      }
    }
  }
  for (const item of cardapio) {
    const [, mes, dia] = item.semana.split("-");
    const corpo = JSON.stringify({
      titulo: "Cardápio da próxima semana",
      corpo: `O cardápio da semana de ${dia}/${mes} ainda não foi publicado.`,
      url: "/cardapio",
      tag: `cardapio-${item.semana}`,
    });
    for (const i of (inscricoes ?? []).filter((x) => x.perfil_id === item.perfil_id)) {
      try {
        await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, corpo, { TTL: 3600 * 12 });
        enviados++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) vencidas.push(i.id);
      }
    }
  }
  for (const item of estoque) {
    const corpo = JSON.stringify({ titulo: item.titulo, corpo: item.corpo, url: `/estoque/${item.residente_id}`, tag: item.movimento_id });
    for (const i of (inscricoes ?? []).filter((x) => x.perfil_id === item.perfil_id)) {
      try {
        await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, corpo, { TTL: 3600 * 6 });
        enviados++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) vencidas.push(i.id);
      }
    }
  }
  if (estoque.length) await sb.rpc("marcar_alertas_estoque", { p_movimentos: [...new Set(estoque.map((e) => e.movimento_id))] });
  for (const item of man) {
    const corpo = JSON.stringify({
      titulo: "MAN vencida",
      corpo: item.qtd === 1 ? "1 idoso está com a MAN vencida ou sem avaliação." : `${item.qtd} idosos estão com a MAN vencida ou sem avaliação.`,
      url: "/nutricao",
      tag: `man-${item.dia}`,
    });
    for (const i of (inscricoes ?? []).filter((x) => x.perfil_id === item.perfil_id)) {
      try {
        await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, corpo, { TTL: 3600 * 12 });
        enviados++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) vencidas.push(i.id);
      }
    }
  }
  for (const item of cuidados) {
    const corpo = JSON.stringify({ titulo: item.titulo, corpo: item.corpo, url: item.url, tag: item.chave });
    for (const i of (inscricoes ?? []).filter((x) => x.perfil_id === item.perfil_id)) {
      try {
        await webpush.sendNotification({ endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } }, corpo, { TTL: 3600 * 6 });
        enviados++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) vencidas.push(i.id);
      }
    }
  }
  if (cuidadosSo.length) await sb.rpc("marcar_alertas_cuidados", { p_chaves: [...new Set(cuidadosSo.map((c) => c.chave))] });
  if (documentos.length) await sb.rpc("marcar_alertas_documentos", { p_chaves: [...new Set(documentos.map((c) => c.chave))] });
  if (indicadores.length) await sb.rpc("marcar_alertas_indicadores", { p_chaves: [...new Set(indicadores.map((c) => c.chave))] });
  if (man.length) await sb.rpc("marcar_aviso_man", { p_dia: man[0].dia });
  for (const semana of new Set(cardapio.map((c) => c.semana))) await sb.rpc("marcar_aviso_cardapio", { p_semana: semana });
  if (saude.length) {
    await sb.rpc("marcar_alertas_saude", {
      p_sinais: [...new Set(saude.filter((s) => s.origem === "sinal").map((s) => s.registro_id))],
      p_registros: [...new Set(saude.filter((s) => s.origem === "registro").map((s) => s.registro_id))],
    });
  }
  if (vencidas.length) await sb.from("push_inscricoes").delete().in("id", [...new Set(vencidas)]);
  const tarefas = [...new Set(lista.map((p) => p.tarefa_id))];
  if (tarefas.length) await sb.from("tarefas").update({ alerta_enviado_em: new Date().toISOString() }).in("id", tarefas);
  return Response.json({ tarefas: tarefas.length, saude: saude.length, cardapio: cardapio.length, man: man.length, cuidados: cuidados.length, enviados });
}
