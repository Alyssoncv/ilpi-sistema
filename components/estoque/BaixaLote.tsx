import { baixarLote } from "@/app/estoque/acoes";
import { formatarQtd } from "@/lib/estoque";

/** Baixa direta de um lote (vencido, estragado ou devolvido). */
export default function BaixaLote({ movimento, sugerido, unidade, voltar }: { movimento: string; sugerido: number; unidade: string; voltar: string }) {
  return (
    <form action={baixarLote} className="grid gap-2 sm:grid-cols-[1fr_8rem_auto] sm:items-end">
      <input type="hidden" name="movimento" value={movimento} />
      <input type="hidden" name="voltar" value={voltar} />
      <label>
        <span className="rotulo">O que aconteceu</span>
        <select name="motivo" className="campo">
          <option>Lote vencido, descartado</option>
          <option>Devolvido à família</option>
          <option>Estragou / avariado</option>
          <option>Lote já acabou</option>
        </select>
      </label>
      <label>
        <span className="rotulo">{unidade === "frascos" ? "Quantos" : "Quantas"} {unidade}</span>
        <input name="quantidade" className="campo" inputMode="decimal" defaultValue={formatarQtd(Math.max(sugerido, 0))} />
      </label>
      <button className="botao-perigo !min-h-11">Dar baixa no lote</button>
      <label className="flex items-start gap-2 text-sm font-medium sm:col-span-3">
        <input type="checkbox" name="confirmo" required className="mt-1 h-5 w-5" />
        <span>Confirmo que conferi o armário e este lote não está mais lá.</span>
      </label>
      <p className="text-xs text-slate-500 sm:col-span-3">A baixa fica registrada com seu nome. &quot;Lote já acabou&quot; só tira da lista, sem descontar do estoque.</p>
    </form>
  );
}
