/** Reduz a foto para no máximo 1600 px e JPEG, para enviar rápido mesmo com sinal fraco. */
export async function comprimirFoto(arquivo: File, maxLado = 1600, qualidade = 0.75): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(arquivo, { imageOrientation: "from-image" });
    const escala = Math.min(1, maxLado / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * escala);
    canvas.height = Math.round(bitmap.height * escala);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", qualidade));
    return blob ?? arquivo;
  } catch {
    return arquivo;
  }
}
