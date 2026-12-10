/** Cabeçalho dos formulários de indicadores e notificação (com logo), para tela e impressão. */
export default function Cabecalho({ inst, titulo, sub }: { inst: { nome?: string | null; cnpj?: string | null } | null; titulo: string; sub: string }) {
  return (
    <header className="flex items-center gap-3 border-b-2 border-slate-400 pb-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo-instituicao.jpeg" alt="" className="h-14 w-14 object-contain" />
      <div>
        <p className="font-bold">
          {inst?.nome ?? "ILPI"}
          {inst?.cnpj && <span className="font-normal text-slate-600"> · CNPJ {inst.cnpj}</span>}
        </p>
        <p className="text-lg font-bold uppercase">{titulo}</p>
        <p className="text-xs text-slate-600">{sub}</p>
      </div>
    </header>
  );
}
