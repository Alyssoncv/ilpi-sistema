import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** Topo das telas dentro de Configurações, com o caminho de volta. */
export default function TopoConfig({ titulo, descricao }: { titulo: string; descricao?: string }) {
  return (
    <header className="space-y-1">
      <Link href="/admin/configuracoes" prefetch={false} className="inline-flex items-center gap-0.5 text-sm font-medium text-teal-700 hover:underline">
        <ChevronLeft size={16} aria-hidden /> Configurações
      </Link>
      <h1 className="text-2xl">{titulo}</h1>
      {descricao && <p className="text-slate-500">{descricao}</p>}
    </header>
  );
}
