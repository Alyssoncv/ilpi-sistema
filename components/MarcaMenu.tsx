"use client";
import { useEffect } from "react";

/** Guarda no navegador o tipo de menu deste usuário, para o esboço de carregamento já mostrar o menu certo. */
export default function MarcaMenu({ tipo }: { tipo: "lateral" | "abas" }) {
  useEffect(() => {
    document.cookie = `ilpi_menu=${tipo}; path=/; max-age=31536000; samesite=lax`;
  }, [tipo]);
  return null;
}
