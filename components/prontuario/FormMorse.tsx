"use client";
import { useState } from "react";
import { salvarMorse } from "@/app/prontuario/acoes-ficha";
import { calcularMorse, FAIXAS_RISCO, ITENS_MORSE, MOTIVOS_MORSE, NOMES_RISCO } from "@/lib/morse";

const pilula =
  "flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50";
const COR = { baixo: "border-teal-200 bg-teal-50 text-teal-950", moderado: "border-amber-300 bg-amber-50 text-amber-950", alto: "border-rose-300 bg-rose-50 text-rose-950" };

export default function FormMorse({ residenteId, hoje, primeira }: { residenteId: string; hoje: string; primeira: boolean }) {
  const [resp, setResp] = useState<Record<string, number>>({});
  const r = calcularMorse(resp);
  const parcial = Object.values(resp).reduce((a, b) => a + b, 0);
  return (
    <form action={salvarMorse} className="cartao space-y-4">
      <input type="hidden" name="residente_id" value={residenteId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className="rotulo">Data da avaliação</span>
          <input type="date" name="avaliado_em" className="campo" defaultValue={hoje} max={hoje} />
        </label>
        <label>
          <span className="rotulo">Motivo</span>
          <select name="motivo" className="campo" defaultValue={primeira ? "admissao" : "rotina"}>
            {MOTIVOS_MORSE.map(([v, t]) => (
              <option key={v} value={v}>{t}</option>
            ))}
          </select>
        </label>
      </div>
      {ITENS_MORSE.map((i, n) => (
        <fieldset key={i.id} className="space-y-1.5 border-t border-slate-100 pt-3">
          <legend className="font-medium">
            {n + 1}. {i.titulo}: <span className="font-normal text-slate-600">{i.pergunta}</span>
          </legend>
          <div className="flex flex-wrap gap-2 pt-1">
            {i.opcoes.map((o) => (
              <label key={o.pontos} className={pilula}>
                <input type="radio" name={`m_${i.id}`} value={o.pontos} required className="h-4 w-4" onChange={() => setResp((x) => ({ ...x, [i.id]: o.pontos }))} />
                {o.texto}
                <span className="text-xs text-slate-500">{o.pontos} pts</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <div className={`rounded-xl border p-3 ${r ? COR[r.risco] : "border-slate-200 bg-slate-50 text-slate-700"}`} aria-live="polite">
        <p className="font-bold">{r ? `${r.pontos} pontos: ${NOMES_RISCO[r.risco]}` : `${parcial} pontos até agora`}</p>
        <p className="text-sm">{FAIXAS_RISCO}</p>
      </div>
      <label className="block">
        <span className="rotulo">Observação e cuidados (opcional)</span>
        <textarea name="observacao" className="campo min-h-20" placeholder="Ex.: grade na cama, acompanhar no banho, calçado fechado" />
      </label>
      <button className="botao w-full sm:w-auto">Salvar avaliação</button>
    </form>
  );
}
