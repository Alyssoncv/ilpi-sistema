"use client";
import { useState } from "react";

export default function CopiarTexto({ texto, rotulo = "Copiar para o WhatsApp" }: { texto: string; rotulo?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <button
      type="button"
      className="botao-secundario"
      onClick={async () => {
        await navigator.clipboard.writeText(texto);
        setCopiado(true);
        setTimeout(() => setCopiado(false), 2000);
      }}
    >
      {copiado ? "Copiado!" : rotulo}
    </button>
  );
}
