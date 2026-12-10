import { NextResponse } from "next/server";
import { linkWhatsApp } from "@/lib/estoque";
import { TIPOS_MENSAGEM } from "@/lib/familia";
import { supabaseServidor } from "@/lib/supabase/server";

const ID = /^[0-9a-f-]{36}$/;

/** Registra a mensagem para a família e abre o WhatsApp com o texto pronto. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const voltar = (msg: string) => NextResponse.redirect(new URL("/familia?erro=" + encodeURIComponent(msg), req.url));
  const [telefone, destinatario] = (u.searchParams.get("para") ?? "").split("|");
  const texto = (u.searchParams.get("texto") ?? "").trim();
  const tipo = u.searchParams.get("tipo") ?? "livre";
  const residente = u.searchParams.get("r") ?? "";
  const registro = u.searchParams.get("reg") ?? "";
  const link = linkWhatsApp(telefone ?? null, texto);
  if (!link || !texto) return voltar("Escolha um telefone válido e escreva a mensagem.");
  if (!(tipo in TIPOS_MENSAGEM)) return voltar("Tipo de mensagem inválido.");
  const sb = await supabaseServidor();
  const { error } = await sb.from("familia_mensagens").insert({
    residente_id: ID.test(residente) ? residente : null,
    tipo,
    destinatario: destinatario || null,
    telefone,
    texto,
    registro_id: ID.test(registro) ? registro : null,
  });
  if (error) return voltar(error.code === "42501" ? "Sem permissão para enviar mensagens à família." : error.message);
  return NextResponse.redirect(link);
}
