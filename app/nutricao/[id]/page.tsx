import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { podeRegistrarNutricao, veProntuario } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { CORES_CLASSIFICACAO, NOMES_CLASSIFICACAO, pontos, proximaMan, type Classificacao } from "@/lib/nutricao";
import { dataHoraLocal, diaLocal } from "@/lib/tarefas";
import { emitirPedidoExame, emitirReceituario, registrarNota } from "../acoes";

interface Man {
  id: string;
  avaliado_em: string;
  peso_kg: number | null;
  imc: number | null;
  pontos_triagem: number;
  pontos_total: number | null;
  classificacao: Classificacao;
  observacao: string | null;
  autor: { nome: string } | null;
}
interface Nota {
  id: string;
  tipo: "estado" | "observacao";
  texto: string;
  criado_em: string;
  autor: { nome: string } | null;
}
interface Documento {
  id: string;
  tipo: "receituario" | "pedido_exame";
  texto: string;
  criado_em: string;
  consulta_id: string | null;
  dispensado: boolean;
  receita_id: string | null;
}

function dataBr(d: string) {
  return d.split("-").reverse().join("/");
}

export default async function NutricaoResidente({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil();
  if (!veProntuario(perfil)) redirect("/");
  const registra = podeRegistrarNutricao(perfil);
  const { id } = await params;
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: residente }, { data: mans }, { data: notas }, { data: docs }] = await Promise.all([
    sb.from("residentes").select("id, nome, quarto, data_nascimento, alergias, diagnosticos, dieta_pastosa, ajuda_alimentar").eq("id", id).maybeSingle(),
    sb.from("avaliacoes_man").select("*, autor:perfis!avaliacoes_man_registrado_por_fkey(nome)").eq("residente_id", id).order("avaliado_em", { ascending: false }),
    sb
      .from("nutricao_registros")
      .select("id, tipo, texto, criado_em, autor:perfis!nutricao_registros_registrado_por_fkey(nome)")
      .eq("residente_id", id)
      .order("criado_em", { ascending: false })
      .limit(50),
    sb.from("nutricao_documentos").select("id, tipo, texto, criado_em, consulta_id, dispensado, receita_id").eq("residente_id", id).order("criado_em", { ascending: false }),
  ]);
  if (!residente) notFound();
  const avaliacoes = (mans ?? []) as unknown as Man[];
  const ultima = avaliacoes[0];
  const proxima = ultima ? proximaMan(ultima.avaliado_em) : null;
  const vencida = !proxima || proxima <= diaLocal(new Date());

  return (
    <Moldura perfil={perfil} atual="/nutricao">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <Link href="/nutricao" className="text-sm font-semibold text-teal-800">
          ← Nutrição
        </Link>
        <header className="space-y-1">
          <h1 className="text-2xl font-bold">{residente.nome}</h1>
          <p className="text-slate-600">
            {[
              residente.quarto && `Quarto ${residente.quarto}`,
              residente.dieta_pastosa && "Dieta pastosa",
              residente.ajuda_alimentar && "Precisa de ajuda para comer",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {residente.alergias && <p className="font-semibold text-rose-700">Alergias: {residente.alergias}</p>}
          {residente.diagnosticos && <p className="text-sm text-slate-600">Diagnósticos: {residente.diagnosticos}</p>}
          <Link href={`/prontuario/${id}`} className="text-sm text-teal-800 underline">
            Ver prontuário completo
          </Link>
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <section className="cartao space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold">MAN (Mini Avaliação Nutricional)</h2>
            {registra && (
              <Link href={`/nutricao/${id}/man`} className="botao">
                Nova MAN
              </Link>
            )}
          </div>
          <p className={vencida ? "font-semibold text-rose-700" : "text-slate-600"}>
            {!ultima ? "Ainda sem MAN." : vencida ? `Vencida: a última foi em ${dataBr(ultima.avaliado_em)}.` : `Próxima em ${dataBr(proxima!)}.`}
          </p>
          {avaliacoes.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-slate-500">
                  <tr>
                    <th className="py-1 pr-3">Data</th>
                    <th className="py-1 pr-3">Resultado</th>
                    <th className="py-1 pr-3">Pontos</th>
                    <th className="py-1 pr-3">Peso</th>
                    <th className="py-1 pr-3">IMC</th>
                    <th className="py-1">Por</th>
                  </tr>
                </thead>
                <tbody>
                  {avaliacoes.map((a) => (
                    <tr key={a.id} className="border-t border-slate-100 align-top">
                      <td className="py-1.5 pr-3 tabular-nums">{dataBr(a.avaliado_em)}</td>
                      <td className="py-1.5 pr-3">
                        <span className={`rounded-lg px-2 py-0.5 ${CORES_CLASSIFICACAO[a.classificacao]}`}>{NOMES_CLASSIFICACAO[a.classificacao]}</span>
                        {a.observacao && <span className="mt-1 block text-slate-600">{a.observacao}</span>}
                      </td>
                      <td className="py-1.5 pr-3 tabular-nums">
                        {a.pontos_total !== null ? `${pontos(a.pontos_total)} de 30` : `${pontos(a.pontos_triagem)} de 14 (triagem)`}
                      </td>
                      <td className="py-1.5 pr-3 tabular-nums">{a.peso_kg !== null ? `${pontos(a.peso_kg)} kg` : ""}</td>
                      <td className="py-1.5 pr-3 tabular-nums">{pontos(a.imc)}</td>
                      <td className="py-1.5 text-slate-500">{a.autor?.nome}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {registra && (
          <section className="cartao space-y-3">
            <h2 className="text-lg font-bold">Estado do idoso e observação nutricional</h2>
            <form action={registrarNota} className="space-y-3">
              <input type="hidden" name="residente_id" value={id} />
              <div className="flex flex-wrap gap-4">
                <label className="flex min-h-11 items-center gap-2">
                  <input type="radio" name="tipo" value="estado" defaultChecked className="h-5 w-5" />
                  Estado do idoso
                </label>
                <label className="flex min-h-11 items-center gap-2">
                  <input type="radio" name="tipo" value="observacao" className="h-5 w-5" />
                  Observação nutricional
                </label>
              </div>
              <textarea name="texto" className="campo min-h-28" required placeholder="Ex.: aceitação da dieta, mastigação, hidratação, pele, peso..." />
              <button className="botao">Registrar</button>
            </form>
          </section>
        )}

        {registra && (
          <details className="cartao">
            <summary className="cursor-pointer text-lg font-bold">Receituário nutricional</summary>
            <form action={emitirReceituario} className="mt-3 space-y-3">
              <input type="hidden" name="residente_id" value={id} />
              <label className="block">
                <span className="rotulo">Orientações</span>
                <textarea name="texto" className="campo min-h-24" placeholder="Ex.: fracionar as refeições, aumentar a ingestão de líquidos..." />
              </label>
              <p className="text-sm text-slate-600">
                Suplementos (opcional). Cada um vai para a medicação do dia depois que a enfermeira aprovar.
              </p>
              {[0, 1].map((i) => (
                <fieldset key={i} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-2">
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
                </fieldset>
              ))}
              <button className="botao">Emitir receituário</button>
            </form>
          </details>
        )}

        {registra && (
          <details className="cartao">
            <summary className="cursor-pointer text-lg font-bold">Pedido de exames</summary>
            <form action={emitirPedidoExame} className="mt-3 space-y-3">
              <input type="hidden" name="residente_id" value={id} />
              <textarea name="texto" className="campo min-h-24" required placeholder={"Um exame por linha. Ex.:\nAlbumina\nHemograma completo"} />
              <button className="botao">Emitir pedido</button>
              <p className="text-xs text-slate-500">O pedido aparece em Consultas e exames para alguém marcar a data.</p>
            </form>
          </details>
        )}

        <section className="space-y-2">
          <h2 className="text-lg font-bold">Documentos</h2>
          {!(docs ?? []).length && <p className="text-slate-600">Nenhum documento emitido.</p>}
          <ul className="space-y-2">
            {((docs ?? []) as Documento[]).map((d) => (
              <li key={d.id} className="cartao flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-500">
                    {dataHoraLocal(d.criado_em)} · {d.tipo === "receituario" ? "Receituário" : "Pedido de exames"}
                    {d.tipo === "pedido_exame" && (d.consulta_id ? " · marcado" : d.dispensado ? " · não será marcado" : " · aguardando marcar")}
                    {d.receita_id && " · com suplemento"}
                  </p>
                  <p className="line-clamp-2 whitespace-pre-line">{d.texto || "Suplementos"}</p>
                </div>
                <Link href={`/nutricao/documento/${d.id}`} className="shrink-0 text-sm font-semibold text-teal-800 underline">
                  Abrir / imprimir
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold">Histórico da nutrição</h2>
          {!(notas ?? []).length && <p className="text-slate-600">Nenhum registro ainda.</p>}
          {((notas ?? []) as unknown as Nota[]).map((n) => (
            <article key={n.id} className={`cartao space-y-1 border-l-4 ${n.tipo === "estado" ? "border-l-teal-600" : "border-l-slate-300"}`}>
              <p className="text-sm text-slate-500">
                {dataHoraLocal(n.criado_em)} · {n.tipo === "estado" ? "Estado do idoso" : "Observação nutricional"} · {n.autor?.nome}
              </p>
              <p className="whitespace-pre-line">{n.texto}</p>
            </article>
          ))}
        </section>
      </main>
    </Moldura>
  );
}
