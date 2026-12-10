import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { podeRegistrarNutricao } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { GLOBAL, pontos, TRIAGEM, type Pergunta } from "@/lib/nutricao";
import { diaLocal } from "@/lib/tarefas";
import { salvarMan } from "../../acoes";

function Questao({ p, padrao }: { p: Pergunta; padrao?: number }) {
  return (
    <fieldset className="space-y-1.5 border-t border-slate-100 pt-3">
      <legend className="font-medium">
        {p.letra}. {p.texto}
      </legend>
      <div className="flex flex-wrap gap-2 pt-1">
        {p.opcoes.map((o) => (
          <label key={o.valor} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50">
            <input type="radio" name={`r_${p.id}`} value={o.valor} defaultChecked={padrao === o.valor} required className="h-4 w-4" />
            {o.texto} <span className="text-slate-500">({pontos(o.valor)})</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export default async function NovaMan({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erro?: string; completa?: string }>;
}) {
  const perfil = await exigirPerfil();
  if (!podeRegistrarNutricao(perfil)) redirect("/");
  const { id } = await params;
  const sp = await searchParams;
  const completa = sp.completa !== "0";
  const sb = await supabaseServidor();
  const [{ data: residente }, { data: ultima }] = await Promise.all([
    sb.from("residentes").select("id, nome, quarto").eq("id", id).maybeSingle(),
    sb.from("avaliacoes_man").select("altura_m").eq("residente_id", id).not("altura_m", "is", null).order("avaliado_em", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!residente) notFound();

  return (
    <Moldura perfil={perfil} atual="/nutricao">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href={`/nutricao/${id}`} className="text-sm font-semibold text-teal-800">
          ← {residente.nome}
        </Link>
        <h1 className="text-2xl font-bold">MAN: {residente.nome}</h1>
        <Avisos erro={sp.erro} />
        <div className="flex gap-2 text-sm">
          <Link href={`/nutricao/${id}/man`} className={`rounded-lg px-3 py-2 font-semibold ${completa ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-700"}`}>
            Completa (30 pontos)
          </Link>
          <Link href={`/nutricao/${id}/man?completa=0`} className={`rounded-lg px-3 py-2 font-semibold ${!completa ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-700"}`}>
            Só triagem (14 pontos)
          </Link>
        </div>

        <form action={salvarMan} className="cartao space-y-4">
          <input type="hidden" name="residente_id" value={id} />
          <input type="hidden" name="completa" value={completa ? "1" : "0"} />
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              <span className="rotulo">Data da avaliação</span>
              <input type="date" name="avaliado_em" className="campo" defaultValue={diaLocal(new Date())} max={diaLocal(new Date())} />
            </label>
            <label>
              <span className="rotulo">Peso (kg)</span>
              <input name="peso" inputMode="decimal" className="campo" placeholder="Ex.: 58,5" />
            </label>
            <label>
              <span className="rotulo">Altura (m ou cm)</span>
              <input name="altura" inputMode="decimal" className="campo" placeholder="Ex.: 1,60" defaultValue={ultima?.altura_m ? pontos(ultima.altura_m) : ""} />
            </label>
            <label>
              <span className="rotulo">Circ. do braço (cm){completa ? "" : " (opcional)"}</span>
              <input name="cb" inputMode="decimal" className="campo" />
            </label>
            <label>
              <span className="rotulo">Circ. da panturrilha (cm)</span>
              <input name="cp" inputMode="decimal" className="campo" />
            </label>
          </div>
          <p className="text-xs text-slate-500">
            O item F (IMC) e, na completa, Q (braço) e R (panturrilha) são calculados pelas medidas. Sem peso e altura, a triagem usa a panturrilha.
          </p>

          <h2 className="text-lg font-bold">Triagem</h2>
          {TRIAGEM.map((p) => (
            <Questao key={p.id} p={p} />
          ))}

          {completa && (
            <>
              <h2 className="pt-2 text-lg font-bold">Avaliação global</h2>
              {GLOBAL.map((p) => (
                <Questao key={p.id} p={p} padrao={p.id === "g" ? 0 : undefined} />
              ))}
            </>
          )}

          <label className="block">
            <span className="rotulo">Observação (opcional)</span>
            <textarea name="observacao" className="campo min-h-20" />
          </label>
          <button className="botao w-full sm:w-auto">Calcular e salvar</button>
        </form>
      </main>
    </Moldura>
  );
}
