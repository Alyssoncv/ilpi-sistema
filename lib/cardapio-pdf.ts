import { getDocumentProxy } from "unpdf";
import { extrairCardapio, type CardapioLido, type TextoPdf } from "./cardapio";

/** Lê o PDF do cardápio (gerado pelo Excel). Devolve itens vazios se o PDF não tiver texto (ex.: foto). */
export async function lerPdfCardapio(bytes: Uint8Array, hoje: Date): Promise<CardapioLido> {
  const pdf = await getDocumentProxy(bytes);
  const textos: TextoPdf[] = [];
  // Só a primeira página: o cardápio da semana cabe em uma folha.
  const pagina = await pdf.getPage(1);
  const conteudo = await pagina.getTextContent();
  for (const item of conteudo.items) {
    if (!("str" in item)) continue;
    textos.push({ str: item.str, x: item.transform[4], y: item.transform[5], w: item.width });
  }
  await pdf.cleanup?.();
  return extrairCardapio(textos, hoje);
}
