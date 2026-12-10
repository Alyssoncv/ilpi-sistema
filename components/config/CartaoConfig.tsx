import Link from "next/link";
import { ArrowRight, type LucideIcon } from "lucide-react";

/** Cartão da central de Configurações (mesmo desenho da central de Integrações do gestao-gd). */
export default function CartaoConfig({
  nome,
  Icone,
  cor,
  ok,
  situacao,
  linhas,
  href,
  botao,
}: {
  nome: string;
  Icone: LucideIcon;
  cor: string;
  ok: boolean;
  situacao: string;
  linhas: string[];
  href: string;
  botao: string;
}) {
  return (
    <div className="cartao flex h-full flex-col p-5 transition-colors hover:border-teal-600/60">
      <div className="mb-4 flex items-center gap-3">
        <span
          className="grid size-11 shrink-0 place-items-center rounded-xl border"
          style={{ color: cor, background: `color-mix(in srgb, ${cor} 16%, transparent)`, borderColor: `color-mix(in srgb, ${cor} 35%, transparent)` }}
          aria-hidden
        >
          <Icone size={22} />
        </span>
        <div className="min-w-0">
          <h2 className="truncate font-semibold">{nome}</h2>
          <p className="flex items-center gap-1.5 text-sm">
            <span className={`inline-block size-2.5 rounded-full ${ok ? "bg-emerald-500" : "bg-amber-500"}`} aria-hidden />
            {situacao}
          </p>
        </div>
      </div>
      <ul className="mb-4 flex-1 space-y-0.5 text-sm text-slate-500">
        {linhas.map((l) => (
          <li key={l} className="truncate" title={l}>
            {l}
          </li>
        ))}
      </ul>
      <Link
        href={href}
        prefetch={false}
        className={`inline-flex min-h-10 items-center gap-1.5 self-start rounded-md px-3.5 text-sm font-semibold transition-transform active:scale-[0.97] ${
          ok ? "border border-slate-300 hover:bg-slate-100" : "bg-[var(--marca)] text-[var(--marca-texto)] hover:bg-[var(--marca-forte)]"
        }`}
      >
        {botao} <ArrowRight size={16} aria-hidden />
      </Link>
    </div>
  );
}
