"use client";
import { useState } from "react";
import { salvarBraden } from "@/app/prontuario/acoes-ficha";
import { calcularBraden, FAIXAS_BRADEN, ITENS_BRADEN, MOTIVOS_BRADEN, NOMES_RISCO_BRADEN, type RiscoBraden } from "@/lib/braden";

const pilula =
  "flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50";
export const COR_BRADEN: Record<RiscoBraden, string> = {
  sem_risco: "border-teal-200 bg-teal-50 text-teal-950",
  baixo: "border-teal-200 bg-teal-50 text-teal-950",
  moderado: "border-amber-300 bg-amber-50 text-amber-950",
  alto: "border-rose-300 bg-rose-50 text-rose-950",
  muito_alto: "border-rose-400 bg-rose-100 text-rose-950",
};

export default function FormBraden({ residenteId, hoje, primeira }: { residenteId: string; hoje: string; primeira: boolean }) {
  const [resp, setResp] = useState<Record<string, number>>({});
  const r = calcularBraden(resp);
  const faltam = ITENS_BRADEN.length - Object.keys(resp).length;
  return (
    <form action={salvarBraden} className="cartao space-y-4">
      <input type="hidden" name="residente_id" value={residenteId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className="rotulo">Data da avaliação</span>
          <input type="date" name="avaliado_em" className="campo" defaultValue={hoje} max={hoje} />
        </label>
        <label>
          <span className="rotulo">Motivo</span>
          <select name="motivo" className="campo" defaultValue={primeira ? "admissao" : "rotina"}>
            {MOTIVOS_BRADEN.map(([v, t]) => (
              <option key={v} value={v}>{t}</option>
            ))}
          </select>
        </label>
      </div>
      {ITENS_BRADEN.map((i, n) => (
        <fieldset key={i.id} className="space-y-1.5 border-t border-slate-100 pt-3">
          <legend className="font-medium">
            {n + 1}. {i.titulo}
          </legend>
          <div className="flex flex-wrap gap-2 pt-1">
            {i.opcoes.map((o) => (
              <label key={o.pontos} className={pilula}>
                <input type="radio" name={`b_${i.id}`} value={o.pontos} required className="h-4 w-4" onChange={() => setResp((x) => ({ ...x, [i.id]: o.pontos }))} />
                {o.texto}
                <span className="text-xs text-slate-500">{o.pontos}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className={`rounded-xl border p-3 ${r ? COR_BRADEN[r.risco] : "border-slate-200 bg-slate-50 text-slate-700"}`} aria-live="polite">
        <p className="font-bold">{r ? `${r.pontos} pontos: ${NOMES_RISCO_BRADEN[r.risco]}` : `Faltam ${faltam} ${faltam === 1 ? "item" : "itens"}`}</p>
        <p className="text-sm">{FAIXAS_BRADEN}</p>
      </div>
      <label className="block">
        <span className="rotulo">Observação e cuidados (opcional)</span>
        <textarea name="observacao" className="campo min-h-20" placeholder="Ex.: colchão pneumático, mudança de decúbito a cada 2 horas, hidratar a pele" />
      </label>
      <button className="botao w-full sm:w-auto">Salvar avaliação</button>
    </form>
  );
}
