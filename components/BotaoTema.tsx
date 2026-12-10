"use client";
import { useEffect, useState } from "react";
import { Moon, Sun, SunMoon } from "lucide-react";
import { aplicarTema, TEMA_PADRAO, type Tema } from "@/lib/tema";

const OPCOES: { valor: Tema; nome: string }[] = [
  { valor: "claro", nome: "Claro" },
  { valor: "escuro", nome: "Escuro" },
  { valor: "auto", nome: "Auto" },
];

export default function BotaoTema({ icone = false }: { icone?: boolean }) {
  const [tema, setTema] = useState<Tema>(TEMA_PADRAO);

  useEffect(() => {
    setTema((localStorage.getItem("tema") as Tema) || TEMA_PADRAO);
    // No modo automático, acompanha quando o aparelho troca de tema.
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const aoMudar = () => aplicarTema((localStorage.getItem("tema") as Tema) || TEMA_PADRAO);
    mq.addEventListener("change", aoMudar);
    return () => mq.removeEventListener("change", aoMudar);
  }, []);

  function escolher(t: Tema) {
    localStorage.setItem("tema", t);
    setTema(t);
    aplicarTema(t);
  }

  if (icone) {
    const ordem: Tema[] = ["escuro", "claro", "auto"];
    const nome = OPCOES.find((o) => o.valor === tema)?.nome ?? "";
    const Icone = tema === "escuro" ? Moon : tema === "claro" ? Sun : SunMoon;
    return (
      <button
        type="button"
        onClick={() => escolher(ordem[(ordem.indexOf(tema) + 1) % ordem.length])}
        title={`Tema: ${nome} (toque para trocar)`}
        aria-label={`Tema: ${nome}. Toque para trocar`}
        className="inline-grid size-9 place-items-center rounded-lg border border-white/10 text-[var(--menu-texto)] hover:bg-white/5 hover:text-[#fff]"
      >
        <Icone size={18} />
      </button>
    );
  }

  return (
    <div role="radiogroup" aria-label="Tema" className="inline-flex rounded-lg border border-slate-300 p-0.5 text-xs">
      {OPCOES.map((o) => (
        <button
          key={o.valor}
          role="radio"
          aria-checked={tema === o.valor}
          onClick={() => escolher(o.valor)}
          className={`rounded-md px-2 py-1 font-medium ${tema === o.valor ? "bg-[var(--marca)] text-[var(--marca-texto)]" : "text-slate-600"}`}
        >
          {o.nome}
        </button>
      ))}
    </div>
  );
}
