"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

export interface ItemMenu {
  href: string;
  nome: string;
}

export default function MenuLateral({
  itens,
  atual,
  nome,
  rodape,
}: {
  itens: ItemMenu[];
  atual: string;
  nome: string;
  rodape: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const caminho = usePathname();
  useEffect(() => setAberto(false), [caminho]);

  const lista = (
    <nav className="flex flex-col gap-1">
      {itens.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          prefetch={false}
          className={`rounded-lg px-3 py-2.5 font-medium ${
            atual === i.href ? "bg-teal-50 text-teal-800" : "text-slate-700 hover:bg-slate-100"
          }`}
        >
          {i.nome}
        </Link>
      ))}
    </nav>
  );

  return (
    <>
      {/* Celular: barra no topo com botão que abre a gaveta */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:hidden">
        <button
          onClick={() => setAberto(true)}
          aria-label="Abrir menu"
          className="-ml-2 rounded-lg px-2 py-1 text-2xl leading-none text-slate-700"
        >
          ☰
        </button>
        <span className="font-bold text-teal-800">ILPI</span>
        <span className="max-w-32 truncate text-sm text-slate-600">{nome}</span>
      </header>

      {aberto && (
        <div className="fixed inset-0 z-30 bg-black/40 md:hidden" onClick={() => setAberto(false)} aria-hidden />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col gap-4 border-r border-slate-200 bg-white p-4 transition-transform md:translate-x-0 ${
          aberto ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-lg font-bold text-teal-800">ILPI</span>
          <button onClick={() => setAberto(false)} aria-label="Fechar menu" className="text-xl text-slate-500 md:hidden">
            ✕
          </button>
        </div>
        <p className="truncate text-sm text-slate-600">{nome}</p>
        <div className="flex-1 overflow-y-auto">{lista}</div>
        {rodape}
      </aside>
    </>
  );
}
