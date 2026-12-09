import Link from "next/link";
import type { Perfil } from "@/lib/tipos";
import BotaoSair from "./BotaoSair";

export default function Cabecalho({ perfil, atual }: { perfil: Perfil; atual: string }) {
  const gestor = perfil.papel !== "colaborador";
  const links = [
    { href: "/tarefas", nome: "Minhas tarefas" },
    ...(gestor ? [{ href: "/painel", nome: "Painel" }] : []),
    ...(gestor
      ? [
          { href: "/admin/modelos", nome: "Tarefas" },
          { href: "/admin/residentes", nome: "Residentes" },
        ]
      : []),
    ...(perfil.papel === "admin"
      ? [
          { href: "/admin/equipe", nome: "Equipe" },
          { href: "/admin/areas", nome: "Áreas" },
        ]
      : []),
  ];
  return (
    <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
        <span className="font-bold text-teal-800">ILPI</span>
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <span>{perfil.nome}</span>
          <BotaoSair />
        </div>
      </div>
      {links.length > 1 && (
        <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-2 pb-2">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${
                atual === l.href ? "bg-teal-50 text-teal-800" : "text-slate-600"
              }`}
            >
              {l.nome}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
