import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import FormMorse from "@/components/prontuario/FormMorse";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha, veProntuario } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { ITENS_MORSE, MOTIVOS_MORSE, NOMES_RISCO, proximaMorse, type Risco } from "@/lib/morse";
import { diaLocal } from "@/lib/tarefas";

interface Avaliacao {
  id: string;
  avaliado_em: string;
  motivo: string;
  respostas: Record<string, number>;
  pontos: number;
  risco: Risco;
  observacao: string | null;
  autor: { nome: string; registro_profissional: string | null } | null;
}
const COR: Record<Risco, string> = { baixo: "bg-teal-100 text-teal-900", moderado: "bg-amber-100 text-amber-900", alto: "bg-rose-100 text-rose-900" };

export default async function RiscoQueda({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string; nova?: string }>;
}) {
  const perfil = await exigirPerfil();
  const { id } = await params;
  if (!veProntuario(perfil) && !podeEditarFicha(perfil)) redirect("/prontuario");
  const pode = podeEditarFicha(perfil);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: residente }, { data }] = await Promise.all([
    sb.from("residentes").select("id, nome").eq("id", id).maybeSingle(),
    sb
      .from("avaliacoes_morse")
      .select("*, autor:perfis!avaliacoes_morse_registrado_por_fkey(nome, registro_profissional)")
      .eq("residente_id", id)
      .order("avaliado_em", { ascending: false })
      .order("criado_em", { ascending: false }),
  ]);
  if (!residente) notFound();
  const lista = (data ?? []) as unknown as Avaliacao[];
  const hoje = diaLocal(new Date());
  const proxima = lista[0] ? proximaMorse(lista[0].avaliado_em) : null;
  const vencida = !lista.length || (proxima !== null && proxima <= hoje);
  const dataBr = (d: string) => d.split("-").reverse().join("/");
  const mostrarForm = pode && (sp.nova === "1" || lista.length === 0);

  return (
    <Moldura perfil={perfil} atual="/prontuario">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href={`/prontuario/${id}`} className="text-sm font-semibold text-teal-800">
          ← {residente.nome}
        </Link>
        <h1 className="text-2xl font-bold">Risco de queda (Escala de Morse)</h1>
        <p className="text-slate-600">Avaliar na admissão, a cada 30 dias e depois de toda queda.</p>
        <Avisos aviso={sp.aviso} erro={sp.erro} />
        {lista.length > 0 && (
          <p className={`rounded-xl p-3 font-semibold ${vencida ? "bg-rose-50 text-rose-900" : "bg-slate-50 text-slate-700"}`}>
            {vencida ? `Reavaliação vencida desde ${dataBr(proxima!)}.` : `Próxima reavaliação: ${dataBr(proxima!)}.`}
          </p>
        )}
        {mostrarForm ? (
          <FormMorse residenteId={id} hoje={hoje} primeira={lista.length === 0} />
        ) : (
          pode && (
            <Link href={`/prontuario/${id}/morse?nova=1`} className="botao inline-block">
              Nova avaliação
            </Link>
          )
        )}
        {lista.length > 0 && <h2 className="pt-2 text-lg font-bold">Avaliações</h2>}
        {lista.map((a, i) => (
          <article key={a.id} className="cartao space-y-2 text-sm">
            <p className="text-base font-bold">
              {a.pontos} pontos · {dataBr(a.avaliado_em)}
              <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-semibold ${COR[a.risco]}`}>{NOMES_RISCO[a.risco]}</span>
              {i === 0 && <span className="ml-2 text-xs font-normal text-slate-500">atual</span>}
            </p>
            <p className="text-slate-600">
              {MOTIVOS_MORSE.find(([m]) => m === a.motivo)?.[1]} · {a.autor?.nome}
              {a.autor?.registro_profissional ? ` (${a.autor.registro_profissional})` : ""}
            </p>
            <ul className="grid gap-x-4 sm:grid-cols-2">
              {ITENS_MORSE.map((x) => (
                <li key={x.id}>
                  <span className="text-slate-500">{x.titulo}:</span> {x.opcoes.find((o) => o.pontos === a.respostas[x.id])?.texto ?? "?"} ({a.respostas[x.id]})
                </li>
              ))}
            </ul>
            {a.observacao && <p><span className="text-slate-500">Observação:</span> {a.observacao}</p>}
          </article>
        ))}
      </main>
    </Moldura>
  );
}
