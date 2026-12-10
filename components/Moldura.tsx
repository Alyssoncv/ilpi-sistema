import Link from "next/link";
import { acessoMedicacao } from "@/lib/sessao-regras";
import type { Perfil } from "@/lib/tipos";
import BotaoSair from "./BotaoSair";
import BotaoTema from "./BotaoTema";
import MenuLateral, { type ItemMenu } from "./MenuLateral";

function itens(perfil: Perfil): ItemMenu[] {
  const lista: ItemMenu[] = [
    { href: "/painel", nome: "Painel" },
    { href: "/agenda", nome: "Agenda" },
    { href: "/visitas", nome: "Visitas" },
    { href: "/consultas", nome: "Consultas e exames" },
    { href: "/medicacao", nome: "Medicação" },
    { href: "/receitas", nome: "Receitas" },
    { href: "/prontuario", nome: "Saúde e prontuário" },
    { href: "/passagem", nome: "Passagem de plantão" },
    { href: "/cardapio", nome: "Cardápio" },
    { href: "/nutricao", nome: "Nutrição" },
    { href: "/tarefas", nome: "Minhas tarefas" },
    { href: "/admin/modelos", nome: "Tarefas da rotina" },
    { href: "/admin/residentes", nome: "Residentes" },
  ];
  if (perfil.papel === "admin") {
    lista.push(
      { href: "/admin/equipe", nome: "Equipe" },
      { href: "/admin/areas", nome: "Áreas" },
      { href: "/admin/configuracoes", nome: "Configurações" },
    );
  }
  return lista;
}

/**
 * Estrutura das telas. Gestores têm menu lateral (fixo no computador, gaveta no celular).
 * Colaboradores têm só uma barra simples no topo, sem menu.
 */
export default function Moldura({ perfil, atual, children }: { perfil: Perfil; atual: string; children: React.ReactNode }) {
  const rodape = (
    <div className="flex items-center justify-between gap-2 text-sm text-slate-600">
      <BotaoTema />
      <BotaoSair />
    </div>
  );

  if (perfil.papel === "colaborador") {
    const med = acessoMedicacao(perfil);
    const abas = [
      { href: "/tarefas", nome: "Tarefas" },
      ...(med.ver ? [{ href: "/medicacao", nome: "Medicação" }] : []),
      ...(med.aprovar ? [{ href: "/receitas", nome: "Receitas" }] : []),
      { href: "/prontuario", nome: "Saúde" },
      { href: "/passagem", nome: "Plantão" },
      { href: "/cardapio", nome: "Cardápio" },
      ...(perfil.nutricionista ? [{ href: "/nutricao", nome: "Nutrição" }] : []),
    ];
    return (
      <>
        <header className="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2">
            <span className="font-bold text-teal-800">ILPI</span>
            <details className="relative">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-lg px-2 text-sm text-slate-700 [&::-webkit-details-marker]:hidden">
                <span className="max-w-48 truncate">{perfil.nome}</span>
                <span aria-hidden="true" className="text-slate-400">▾</span>
              </summary>
              <div className="absolute right-0 mt-1 w-56 space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
                <div>
                  <p className="mb-1 text-xs font-medium text-slate-500">Aparência</p>
                  <BotaoTema />
                </div>
                <div className="border-t border-slate-100 pt-2 text-sm">
                  <BotaoSair />
                </div>
              </div>
            </details>
          </div>
          {abas.length > 1 && (
            <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2">
              {abas.map((a) => (
                <Link
                  key={a.href}
                  href={a.href}
                  prefetch={false}
                  className={`flex min-h-10 flex-1 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm font-semibold ${
                    atual === a.href ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {a.nome}
                </Link>
              ))}
            </nav>
          )}
        </header>
        {children}
      </>
    );
  }

  return (
    <div className="md:pl-60">
      <MenuLateral itens={itens(perfil)} atual={atual} nome={perfil.nome} rodape={rodape} />
      {children}
    </div>
  );
}
