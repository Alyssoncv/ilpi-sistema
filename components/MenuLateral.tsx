"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Apple,
  Boxes,
  ArrowLeftRight,
  CalendarDays,
  ClipboardList,
  FileText,
  HandHeart,
  HeartPulse,
  IdCard,
  LayoutDashboard,
  ListChecks,
  Menu,
  Pill,
  Settings,
  Stethoscope,
  Syringe,
  ChartColumn,
  FileHeart,
  Siren,
  FolderLock,
  MessageCircleHeart,
  FolderOpen,
  UserRound,
  Users,
  UtensilsCrossed,
  X,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "./Logo";

const ICONES = {
  painel: LayoutDashboard,
  tarefas: ListChecks,
  cuidados: HandHeart,
  passagem: ArrowLeftRight,
  agenda: CalendarDays,
  visitas: Users,
  prontuario: HeartPulse,
  medicacao: Pill,
  receitas: FileText,
  estoque: Boxes,
  consultas: Stethoscope,
  vacinas: Syringe,
  indicadores: ChartColumn,
  pais: FileHeart,
  contingencia: Siren,
  documentos: FolderLock,
  familia: MessageCircleHeart,
  relatorios: FolderOpen,
  nutricao: Apple,
  cardapio: UtensilsCrossed,
  rotina: ClipboardList,
  residentes: UserRound,
  equipe: IdCard,
  configuracoes: Settings,
} satisfies Record<string, LucideIcon>;

export interface ItemMenu {
  href: string;
  nome: string;
  icone: keyof typeof ICONES;
  /** Número na bolinha (pendências). Zero não aparece. */
  contador?: number;
  tom?: "vermelho" | "amarelo";
  dica?: string;
  /** Outras telas que acendem este item (ex.: Áreas acende Configurações). */
  tambem?: string[];
}
export interface GrupoMenu {
  titulo?: string;
  separado?: boolean;
  itens: ItemMenu[];
}

export default function MenuLateral({
  grupos,
  atual,
  instituicao,
  usuario,
  papel,
  acoes,
}: {
  grupos: GrupoMenu[];
  atual: string;
  instituicao: string;
  usuario: string;
  papel: string;
  acoes: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  const caminho = usePathname();
  useEffect(() => setAberto(false), [caminho]);

  const ativo = (i: ItemMenu) => atual === i.href || (i.tambem ?? []).includes(atual);
  const itemAtual = grupos.flatMap((g) => g.itens).find(ativo);

  return (
    <>
      {/* Celular: barra azul-marinho no topo com botão que abre a gaveta */}
      <header className="sticky top-0 z-20 flex items-center gap-3 bg-[var(--menu)] px-3 py-2 text-[#fff] shadow-sm md:hidden print:hidden">
        <button
          onClick={() => setAberto(true)}
          aria-label="Abrir menu"
          className="inline-grid size-10 place-items-center rounded-lg border border-white/10 active:scale-95"
        >
          <Menu size={22} />
        </button>
        <span className="min-w-0 flex-1 truncate font-[family-name:var(--fonte-titulo)] font-bold">
          {itemAtual?.nome ?? instituicao}
        </span>
        <Logo />
      </header>

      {aberto && <div className="fixed inset-0 z-30 bg-black/50 md:hidden" onClick={() => setAberto(false)} aria-hidden />}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col bg-[var(--menu)] text-[var(--menu-texto)] transition-transform md:w-60 md:translate-x-0 ${
          aberto ? "translate-x-0 shadow-2xl" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-2.5 px-5 pb-3 pt-4">
          <Logo />
          <Link href="/painel" prefetch={false} className="min-w-0 flex-1 leading-tight">
            <span className="line-clamp-2 block font-[family-name:var(--fonte-titulo)] text-[0.95rem] font-extrabold text-[#fff]">
              {instituicao}
            </span>
            <span className="block text-[0.65rem] font-semibold uppercase tracking-[0.08em] text-[#5b7190]">Gestão da ILPI</span>
          </Link>
          <button onClick={() => setAberto(false)} aria-label="Fechar menu" className="p-1 md:hidden">
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-3">
          {grupos.map((g, n) => (
            <div key={g.titulo ?? n} className={g.separado ? "mt-3 border-t border-white/5 pt-3" : ""}>
              {g.titulo && (
                <div className="px-2.5 pb-1 pt-4 text-[0.68rem] font-medium uppercase tracking-[0.08em] text-[#5b7190]">{g.titulo}</div>
              )}
              {g.itens.map((i) => {
                const Icone = ICONES[i.icone];
                const on = ativo(i);
                return (
                  <Link
                    key={i.href}
                    href={i.href}
                    prefetch={false}
                    aria-current={on ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-lg px-2.5 py-2 text-[0.92rem] transition-colors active:scale-[0.98] ${
                      on ? "bg-[#ffc20e]/15 text-[#fff] shadow-[inset_3px_0_0_#ffc20e]" : "hover:bg-white/5 hover:text-[#fff]"
                    }`}
                  >
                    <Icone size={18} className={on ? "text-[#ffc20e]" : ""} aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{i.nome}</span>
                    {!!i.contador && (
                      <span
                        title={i.dica}
                        aria-label={`${i.contador} ${i.dica ?? "pendentes"}`}
                        className={`min-w-5 rounded-full px-1.5 text-center text-[0.7rem] font-bold leading-5 ${
                          i.tom === "vermelho" ? "bg-[#d63c3c] text-[#fff]" : "bg-[#ffc20e] text-[#021b37]"
                        }`}
                      >
                        {i.contador}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="flex items-center gap-2 border-t border-white/5 px-4 py-3 text-sm">
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate font-semibold text-[#fff]">{usuario}</div>
            <div className="text-xs">{papel}</div>
          </div>
          {acoes}
        </div>
      </aside>
    </>
  );
}
