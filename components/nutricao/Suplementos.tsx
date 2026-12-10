"use client";
import { useState } from "react";

/** Campos de suplemento do receituário: começa com um e vai adicionando. */
export default function Suplementos() {
  const [ids, setIds] = useState([0]);
  const [proximo, setProximo] = useState(1);
  return (
    <div className="space-y-3">
      {ids.map((id, i) => (
        <fieldset key={id} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
          <legend className="px-1 text-sm font-medium text-slate-600">Suplemento {i + 1}</legend>
          <input name="s_medicamento" className="campo" placeholder="Nome (ex.: suplemento hipercalórico)" aria-label="Nome do suplemento" />
          <input name="s_apresentacao" className="campo" placeholder="Apresentação (ex.: pó 400 g)" aria-label="Apresentação" />
          <input name="s_dose" className="campo" placeholder="Dose (ex.: 1 medida em 200 ml de leite)" aria-label="Dose" />
          <input name="s_horarios" className="campo" placeholder="Horários (ex.: 10:00, 15:00)" aria-label="Horários" />
          <label className="block">
            <span className="rotulo">Até (opcional)</span>
            <input type="date" name="s_fim" className="campo" />
          </label>
          <input name="s_instrucoes" className="campo self-end" placeholder="Instruções (opcional)" aria-label="Instruções" />
          {ids.length > 1 && (
            <button type="button" onClick={() => setIds(ids.filter((x) => x !== id))} className="justify-self-start text-sm text-rose-700 underline sm:col-span-2">
              Remover este suplemento
            </button>
          )}
        </fieldset>
      ))}
      <button
        type="button"
        onClick={() => {
          setIds([...ids, proximo]);
          setProximo(proximo + 1);
        }}
        className="botao-secundario"
      >
        + Adicionar suplemento
      </button>
    </div>
  );
}
