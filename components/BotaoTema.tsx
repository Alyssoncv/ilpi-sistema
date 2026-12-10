"use client";
import { useEffect, useState } from "react";
import { aplicarTema, type Tema } from "@/lib/tema";

const OPCOES: { valor: Tema; nome: string }[] = [
  { valor: "claro", nome: "Claro" },
  { valor: "escuro", nome: "Escuro" },
  { valor: "auto", nome: "Auto" },
];

export default function BotaoTema() {
  const [tema, setTema] = useState<Tema>("auto");

  useEffect(() => {
    setTema((localStorage.getItem("tema") as Tema) || "auto");
    // No modo automático, acompanha quando o aparelho troca de tema.
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const aoMudar = () => aplicarTema((localStorage.getItem("tema") as Tema) || "auto");
    mq.addEventListener("change", aoMudar);
    return () => mq.removeEventListener("change", aoMudar);
  }, []);

  function escolher(t: Tema) {
    localStorage.setItem("tema", t);
    setTema(t);
    aplicarTema(t);
  }

  return (
    <div role="radiogroup" aria-label="Tema" className="inline-flex rounded-lg border border-slate-300 p-0.5 text-xs">
      {OPCOES.map((o) => (
        <button
          key={o.valor}
          role="radio"
          aria-checked={tema === o.valor}
          onClick={() => escolher(o.valor)}
          className={`rounded-md px-2 py-1 font-medium ${tema === o.valor ? "bg-teal-700 text-white" : "text-slate-600"}`}
        >
          {o.nome}
        </button>
      ))}
    </div>
  );
}
