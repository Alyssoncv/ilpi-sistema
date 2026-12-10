import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import FormDependencia from "@/components/prontuario/FormDependencia";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha, veProntuario } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { ABVDS, GRAU_ROMANO, textoResposta, type Grau } from "@/lib/dependencia";
import { diaLocal } from "@/lib/tarefas";

interface Avaliacao {
  id: string;
  avaliado_em: string;
  respostas: Record<string, string>;
  comprometimento_cognitivo: boolean;
  grau_sugerido: number | null;
  grau: number;
  justificativa: string | null;
  cuidados_enfermagem: string | null;
  dispositivos: string | null;
  frequencia_decubito: string | null;
  autor: { nome: string; registro_profissional: string | null } | null;
}

export default async function AvaliacaoDependencia({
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
    sb.from("residentes").select("id, nome, quarto").eq("id", id).maybeSingle(),
    sb
      .from("avaliacoes_dependencia")
      .select("*, autor:perfis!avaliacoes_dependencia_registrado_por_fkey(nome, registro_profissional)")
      .eq("residente_id", id)
      .order("avaliado_em", { ascending: false })
      .order("criado_em", { ascending: false }),
  ]);
  if (!residente) notFound();
  const avaliacoes = (data ?? []) as unknown as Avaliacao[];
  const mostrarForm = pode && (sp.nova === "1" || avaliacoes.length === 0);
  const dataBr = (d: string) => d.split("-").reverse().join("/");

  return (
    <Moldura perfil={perfil} atual="/prontuario">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href={`/prontuario/${id}`} className="text-sm font-semibold text-teal-800">
          ← {residente.nome}
        </Link>
        <h1 className="text-2xl font-bold">Grau de dependência</h1>
        <p className="text-slate-600">RDC 502/2021, art. 3º, IV. A avaliação mais recente define o grau do residente.</p>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        {mostrarForm ? (
          <FormDependencia residenteId={id} hoje={diaLocal(new Date())} />
        ) : (
          pode && (
            <Link href={`/prontuario/${id}/dependencia?nova=1`} className="botao inline-block">
              Nova avaliação
            </Link>
          )
        )}

        {avaliacoes.length > 0 && <h2 className="pt-2 text-lg font-bold">Avaliações</h2>}
        {avaliacoes.map((a, i) => (
          <article key={a.id} className="cartao space-y-2 text-sm">
            <p className="text-base font-bold">
              Grau {GRAU_ROMANO[a.grau as Grau]} · {dataBr(a.avaliado_em)}
              {i === 0 && <span className="ml-2 rounded-full bg-teal-100 px-2 py-0.5 text-xs font-semibold text-teal-900">atual</span>}
            </p>
            <p className="text-slate-600">
              {a.autor?.nome}
              {a.autor?.registro_profissional ? ` (${a.autor.registro_profissional})` : ""}
              {a.grau_sugerido && a.grau_sugerido !== a.grau ? ` · sugerido pelo sistema: grau ${GRAU_ROMANO[a.grau_sugerido as Grau]}` : ""}
            </p>
            <ul className="grid gap-x-4 sm:grid-cols-2">
              {ABVDS.map((x) => (
                <li key={x.id}>
                  <span className="text-slate-500">{x.texto}:</span> {textoResposta(x.id, a.respostas[x.id])}
                </li>
              ))}
              <li>
                <span className="text-slate-500">Comprometimento cognitivo:</span> {a.comprometimento_cognitivo ? "Sim" : "Não"}
              </li>
            </ul>
            {a.justificativa && <p><span className="text-slate-500">Justificativa:</span> {a.justificativa}</p>}
            {a.cuidados_enfermagem && <p><span className="text-slate-500">Cuidados de enfermagem:</span> {a.cuidados_enfermagem}</p>}
            {a.dispositivos && <p><span className="text-slate-500">Dispositivos:</span> {a.dispositivos}</p>}
            {a.frequencia_decubito && <p><span className="text-slate-500">Mudança de decúbito:</span> {a.frequencia_decubito}</p>}
          </article>
        ))}
      </main>
    </Moldura>
  );
}
