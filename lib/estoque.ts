import type { Controle } from "./medicacao";

export type ModoEstoque = "unidade" | "frasco";

export interface ResumoItem {
  item_id: string;
  residente_id: string;
  residente_nome: string;
  responsavel_nome: string | null;
  responsavel_telefone: string | null;
  nome: string;
  modo: ModoEstoque;
  controle: Controle;
  dias_aviso: number;
  saldo: number;
  consumo_dia: number;
  dias_restantes: number | null;
  pedir: boolean;
  proxima_validade: string | null;
  ultima_contagem: string | null;
  em_uso: boolean;
}

export const DIAS_VALIDADE = 90;
export const DIAS_CONTAGEM = 7;

/** "1 comprimido" -> 1; "1/2 comprimido" ou "meio" -> 0.5; "2 cápsulas" -> 2; "20 gotas" -> null (é frasco). */
export function qtdDaDose(dose: string): number | null {
  const t = dose.toLowerCase().trim();
  if (/gota|ml|mL|aplica|jato|puff|camada/.test(t)) return null;
  if (/^(meio|½)/.test(t)) return 0.5;
  const frac = t.match(/^(\d+)\s*\/\s*(\d+)/);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  const n = t.match(/^(\d+(?:[.,]\d+)?)/);
  return n ? Number(n[1].replace(",", ".")) : null;
}

/** Remédios de gota, líquido, pomada etc. vão por frasco. */
export function modoSugerido(dose: string, apresentacao: string | null): ModoEstoque {
  return /gota|ml|xarope|solu|suspens|pomada|creme|spray|colírio|frasco/i.test(`${dose} ${apresentacao ?? ""}`) ? "frasco" : "unidade";
}

export function diasAte(data: string, hoje: string): number {
  return Math.round((new Date(`${data}T12:00:00Z`).getTime() - new Date(`${hoje}T12:00:00Z`).getTime()) / 86_400_000);
}

export function situacaoValidade(validade: string | null, hoje: string): "vencido" | "vence_logo" | null {
  if (!validade) return null;
  const d = diasAte(validade, hoje);
  if (d < 0) return "vencido";
  return d <= DIAS_VALIDADE ? "vence_logo" : null;
}

export function contagemPendente(i: Pick<ResumoItem, "controle" | "ultima_contagem">, agora: Date): boolean {
  if (i.controle === "nenhum") return false;
  if (!i.ultima_contagem) return true;
  return agora.getTime() - new Date(i.ultima_contagem).getTime() > DIAS_CONTAGEM * 86_400_000;
}

export function formatarQtd(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ",");
}

export function textoSaldo(i: Pick<ResumoItem, "modo" | "saldo" | "dias_restantes">): string {
  if (i.modo === "frasco") return i.saldo === 1 ? "1 frasco fechado" : `${formatarQtd(i.saldo)} frascos fechados`;
  const base = `${formatarQtd(i.saldo)} ${i.saldo === 1 ? "unidade" : "unidades"}`;
  return i.dias_restantes === null ? base : `${base} · dá para ${i.dias_restantes} ${i.dias_restantes === 1 ? "dia" : "dias"}`;
}

/** Até quando dá (data local AAAA-MM-DD). */
export function acabaEm(dias: number | null, hoje: string): string | null {
  if (dias === null) return null;
  const d = new Date(`${hoje}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Mensagem pronta para a família, no WhatsApp. */
export function textoPedidoFamilia(
  residente: string,
  responsavel: string | null,
  itens: Pick<ResumoItem, "nome" | "modo" | "dias_restantes">[],
  hoje: string,
): string {
  const primeiro = residente.split(" ")[0];
  const linhas = itens.map((i) => {
    const fim = acabaEm(i.dias_restantes, hoje);
    return `• ${i.nome}${fim ? ` (dá até ${fim.split("-").reverse().slice(0, 2).join("/")})` : i.modo === "frasco" ? " (último frasco aberto)" : ""}`;
  });
  return [
    `Olá${responsavel ? `, ${responsavel.split(" ")[0]}` : ""}! Tudo bem?`,
    `Os remédios de ${primeiro} estão acabando. Precisamos de:`,
    ...linhas,
    "Pode trazer ou nos avisar quando for enviar? Obrigado!",
  ].join("\n");
}

/** Link do WhatsApp com o texto. Telefone brasileiro sem DDI ganha o 55. */
export function linkWhatsApp(telefone: string | null, texto: string): string | null {
  const so = (telefone ?? "").replace(/\D/g, "");
  if (so.length < 10) return null;
  const numero = so.length <= 11 ? `55${so}` : so;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}
