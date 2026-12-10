import "server-only";
import { createECDH, createHash } from "node:crypto";

/**
 * Chaves VAPID (identificam o app para o serviço de notificações do celular),
 * derivadas da CHAVE_ALERTAS. Assim só existe um segredo para configurar, e as
 * inscrições continuam válidas enquanto essa chave não mudar.
 */
export function chavesVapid(): { publica: string; privada: string } | null {
  const segredo = process.env.CHAVE_ALERTAS;
  if (!segredo || segredo.length < 20) return null;
  const privada = createHash("sha256").update(`vapid:${segredo}`).digest();
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(privada);
  return {
    publica: ecdh.getPublicKey().toString("base64url"),
    privada: privada.toString("base64url"),
  };
}
