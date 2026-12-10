
export const dynamic = "force-dynamic";
import { chavesVapid } from "@/lib/vapid";

/** Chave pública para o celular se inscrever nas notificações. */
export function GET() {
  const chaves = chavesVapid();
  if (!chaves) return Response.json({ erro: "Alertas não configurados" }, { status: 503 });
  return Response.json({ chave: chaves.publica });
}
