"use client";
export default function BotaoImprimir() {
  return (
    <button onClick={() => window.print()} className="botao">
      Imprimir ou salvar em PDF
    </button>
  );
}
