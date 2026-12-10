/** PIA: revisão a cada 3 meses ou quando necessário. */
export const MESES_REVISAO_PIA = 3;
export const MOTIVOS_PIA: [string, string][] = [
  ["admissao", "Elaboração na admissão"],
  ["trimestral", "Revisão trimestral"],
  ["mudanca", "Mudança no quadro"],
];

/** Mesma data 3 meses depois; se o mês não tiver o dia (31/11), vai para o último dia do mês. */
export function proximaRevisaoPia(data: string, meses = MESES_REVISAO_PIA): string {
  const [a, m, d] = data.split("-").map(Number);
  const alvo = new Date(Date.UTC(a, m - 1 + meses, 1));
  const ultimo = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate();
  alvo.setUTCDate(Math.min(d, ultimo));
  return alvo.toISOString().slice(0, 10);
}

export function idade(nascimento: string | null, hoje: string): number | null {
  if (!nascimento) return null;
  const [a, m, d] = nascimento.split("-").map(Number);
  const [ha, hm, hd] = hoje.split("-").map(Number);
  return ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0);
}
