import { NextResponse } from "next/server";
import { supabaseServidor } from "@/lib/supabase/server";

/** Abre o arquivo de um documento: confere a permissão, registra quem abriu e manda para um link de 2 minutos. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Não encontrado", { status: 404 });
  const sb = await supabaseServidor();
  const { data: doc } = await sb.from("documentos").select("arquivo").eq("id", id).maybeSingle();
  if (!doc?.arquivo) return NextResponse.redirect(new URL("/documentos?erro=" + encodeURIComponent("Sem permissão ou sem arquivo."), req.url));
  const { error: erroAcesso } = await sb.from("documentos_acessos").insert({ documento_id: id });
  if (erroAcesso) return NextResponse.redirect(new URL("/documentos?erro=" + encodeURIComponent("Sem permissão."), req.url));
  const { data } = await sb.storage.from("institucional").createSignedUrl(doc.arquivo, 120);
  if (!data?.signedUrl) return NextResponse.redirect(new URL("/documentos?erro=" + encodeURIComponent("Não foi possível abrir o arquivo."), req.url));
  return NextResponse.redirect(data.signedUrl);
}
