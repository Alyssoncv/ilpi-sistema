"use client";
import { useState } from "react";
import { salvarDependencia } from "@/app/prontuario/acoes-ficha";
import { ABVDS, dependencias, GRAU_ROMANO, NOMES_GRAU, sugerirGrau, type Grau } from "@/lib/dependencia";

const pilula =
  "flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50";

export default function FormDependencia({ residenteId, hoje }: { residenteId: string; hoje: string }) {
  const [respostas, setRespostas] = useState<Record<string, string>>({});
  const [cognitivo, setCognitivo] = useState<boolean | null>(null);
  const [escolhido, setEscolhido] = useState<Grau | null>(null);
  const sugerido = cognitivo === null ? null : sugerirGrau(respostas, cognitivo);
  const grau = escolhido ?? sugerido;
  const n = dependencias(respostas).length;

  return (
    <form action={salvarDependencia} className="cartao space-y-4">
      <input type="hidden" name="residente_id" value={residenteId} />
      <label className="block max-w-xs">
        <span className="rotulo">Data da avaliação</span>
        <input type="date" name="avaliado_em" className="campo" defaultValue={hoje} max={hoje} />
      </label>

      <h2 className="text-lg font-bold">Atividades básicas de vida diária</h2>
      {ABVDS.map((a) => (
        <fieldset key={a.id} className="space-y-1.5 border-t border-slate-100 pt-3">
          <legend className="font-medium">{a.texto}</legend>
          <div className="flex flex-wrap gap-2 pt-1">
            {a.opcoes.map((o) => (
              <label key={o.valor} className={pilula}>
                <input
                  type="radio"
                  name={`abvd_${a.id}`}
                  value={o.valor}
                  required
                  className="h-4 w-4"
                  onChange={() => setRespostas((r) => ({ ...r, [a.id]: o.valor }))}
                />
                {o.texto}
              </label>
            ))}
          </div>
        </fieldset>
      ))}

      <fieldset className="space-y-1.5 border-t border-slate-100 pt-3">
        <legend className="font-medium">Tem comprometimento cognitivo (não controlado)?</legend>
        <div className="flex flex-wrap gap-2 pt-1">
          {[
            ["nao", "Não, ou alteração controlada"],
            ["sim", "Sim"],
          ].map(([v, t]) => (
            <label key={v} className={pilula}>
              <input type="radio" name="cognitivo" value={v} required className="h-4 w-4" onChange={() => setCognitivo(v === "sim")} />
              {t}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="rounded-xl border border-teal-200 bg-teal-50 p-3 text-teal-950" aria-live="polite">
        {sugerido ? (
          <>
            <p className="font-bold">Grau sugerido: {GRAU_ROMANO[sugerido]}</p>
            <p className="text-sm">
              {cognitivo ? "Comprometimento cognitivo." : `Depende de ajuda em ${n} de ${ABVDS.length} atividades.`} {NOMES_GRAU[sugerido]}.
            </p>
          </>
        ) : (
          <p className="text-sm">Responda todas as atividades e a pergunta do cognitivo para ver o grau sugerido.</p>
        )}
      </div>

      <fieldset className="space-y-1.5">
        <legend className="font-medium">Grau atribuído</legend>
        <div className="flex flex-wrap gap-2 pt-1">
          {([1, 2, 3] as Grau[]).map((g) => (
            <label key={g} className={pilula}>
              <input type="radio" name="grau" value={g} checked={grau === g} onChange={() => setEscolhido(g)} required className="h-4 w-4" />
              Grau {GRAU_ROMANO[g]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="rotulo">Justificativa clínica{grau && sugerido && grau !== sugerido ? " (obrigatória: diferente do sugerido)" : ""}</span>
        <textarea name="justificativa" className="campo min-h-20" required={!!(grau && sugerido && grau !== sugerido)} />
      </label>

      <h2 className="text-lg font-bold">Necessidades específicas</h2>
      <label className="block">
        <span className="rotulo">Cuidados de enfermagem (curativos, sondas, oxigênio)</span>
        <input name="cuidados_enfermagem" className="campo" />
      </label>
      <label className="block">
        <span className="rotulo">Dispositivos assistivos necessários</span>
        <input name="dispositivos" className="campo" />
      </label>
      <label className="block">
        <span className="rotulo">Mudança de decúbito (frequência; vazio = não precisa)</span>
        <input name="frequencia_decubito" className="campo" placeholder="Ex.: a cada 2 horas" />
      </label>
      <button className="botao w-full sm:w-auto">Salvar avaliação</button>
    </form>
  );
}
