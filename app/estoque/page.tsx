import Link from "next/link";
import Avisos from "@/components/Avisos";
import CopiarTexto from "@/components/CopiarTexto";
import Moldura from "@/components/Moldura";
import { exigirMedicacao } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { contagemPendente, linkWhatsApp, situacaoValidade, textoPedidoFamilia, textoSaldo, type ResumoItem } from "@/lib/estoque";
import { diaLocal } from "@/lib/tarefas";
import { encerrarLote } from "./acoes";

export default async function Estoque({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const { perfil, acesso } = await exigirMedicacao();
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const hoje = diaLocal(new Date());
  const limite = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const [{ data: resumo, error }, { data: lotes }, { data: encerrados }, { data: semEstoque }, { data: residentes }] = await Promise.all([
    sb.rpc("estoque_resumo"),
    sb
      .from("movimentos_estoque")
      .select("id, item_id, lote, validade, quantidade, item:estoque_itens(nome, residente:residentes(nome))")
      .eq("tipo", "entrada")
      .not("validade", "is", null)
      .lte("validade", limite)
      .order("validade"),
    sb.from("lotes_encerrados").select("movimento_id"),
    sb.from("prescricoes").select("id, residente_id").eq("status", "ativa").is("estoque_item_id", null),
    sb.from("residentes").select("id, nome, quarto").eq("ativo", true).order("nome"),
  ]);
  const itens = (resumo ?? []) as ResumoItem[];
  const saldoPorItem = new Map(itens.map((i) => [i.item_id, i.saldo]));
  const fechados = new Set((encerrados ?? []).map((e) => e.movimento_id));
  const validades = ((lotes ?? []) as unknown as { id: string; item_id: string; lote: string | null; validade: string; quantidade: number; item: { nome: string; residente: { nome: string } | null } | null }[]).filter(
    (l) => !!l.validade && !fechados.has(l.id) && (saldoPorItem.get(l.item_id) ?? 0) > 0,
  );
  const pedir = new Map<string, ResumoItem[]>();
  for (const i of itens.filter((x) => x.pedir)) pedir.set(i.residente_id, [...(pedir.get(i.residente_id) ?? []), i]);
  const contar = itens.filter((i) => contagemPendente(i, new Date()));
  const semLigacao = new Map<string, number>();
  for (const p of semEstoque ?? []) semLigacao.set(p.residente_id, (semLigacao.get(p.residente_id) ?? 0) + 1);
  const qtdItens = new Map<string, number>();
  for (const i of itens) qtdItens.set(i.residente_id, (qtdItens.get(i.residente_id) ?? 0) + 1);

  return (
    <Moldura perfil={perfil} atual="/estoque">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <header>
          <h1 className="text-2xl font-bold">Estoque de remédios</h1>
          <p className="text-slate-600">Cada dose dada desconta sozinha. Aviso para pedir 7 dias antes de acabar.</p>
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro ?? (error ? "Não foi possível carregar o estoque." : undefined)} />

        {semLigacao.size > 0 && (
          <section className="cartao space-y-3 border-l-4 border-l-amber-500">
            <div>
              <h2 className="text-lg font-bold">Para começar: ligue os remédios ao estoque</h2>
              <p className="text-sm text-slate-600">
                Estes residentes têm remédios em uso que ainda não estão no estoque. Abra cada um, ligue os remédios e registre a entrada do que tem no armário.
              </p>
            </div>
            <div className="flex flex-col gap-2">
              {[...semLigacao.entries()].map(([rid, n]) => (
                <Link key={rid} href={`/estoque/${rid}`} className="botao justify-between">
                  <span>{(residentes ?? []).find((r) => r.id === rid)?.nome}</span>
                  <span className="text-sm font-normal">
                    {n === 1 ? "1 remédio para ligar" : `${n} remédios para ligar`} ›
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-lg font-bold">Pedir remédio {pedir.size > 0 && <span className="text-rose-700">({[...pedir.values()].flat().length})</span>}</h2>
          {pedir.size === 0 && <p className="cartao text-slate-600">Nenhum remédio perto de acabar.</p>}
          {[...pedir.entries()].map(([rid, lista]) => {
            const r = lista[0];
            const msg = textoPedidoFamilia(r.residente_nome, r.responsavel_nome, lista, hoje);
            const wa = linkWhatsApp(r.responsavel_telefone, msg);
            return (
              <article key={rid} className="cartao space-y-2 border-l-4 border-l-rose-600">
                <Link href={`/estoque/${rid}`} className="font-semibold underline-offset-2 hover:underline">
                  {r.residente_nome}
                </Link>
                <ul className="text-sm">
                  {lista.map((i) => (
                    <li key={i.item_id}>
                      {i.nome}: <span className="font-semibold text-rose-700">{textoSaldo(i)}</span>
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-slate-500">
                  Família: {r.responsavel_nome ?? "sem responsável cadastrado"}
                  {r.responsavel_telefone && ` · ${r.responsavel_telefone}`}
                </p>
                <div className="flex flex-wrap gap-2">
                  {wa && (
                    <a href={wa} target="_blank" rel="noreferrer" className="botao">
                      Mandar no WhatsApp
                    </a>
                  )}
                  <CopiarTexto texto={msg} rotulo="Copiar mensagem" />
                </div>
              </article>
            );
          })}
        </section>

        {validades.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-bold">Validade nos próximos 30 dias ({validades.length})</h2>
            {validades.map((l) => {
              const s = situacaoValidade(l.validade, hoje);
              return (
                <article key={l.id} className={`cartao space-y-2 border-l-4 ${s === "vencido" ? "border-l-rose-600" : "border-l-amber-500"}`}>
                  <p className="text-sm">
                    <span className="font-semibold">{l.item?.residente?.nome}</span> · {l.item?.nome}
                    {l.lote && ` · lote ${l.lote}`}
                  </p>
                  <p className={`text-sm font-semibold ${s === "vencido" ? "text-rose-700" : "text-amber-800"}`}>
                    {s === "vencido" ? "Vencido em" : "Vence em"} {l.validade.split("-").reverse().join("/")}
                  </p>
                  {acesso.cadastrar && (
                    <form action={encerrarLote} className="flex flex-wrap gap-2">
                      <input type="hidden" name="movimento" value={l.id} />
                      <select name="motivo" className="campo !w-auto">
                        <option>Lote já acabou</option>
                        <option>Descartado (vencido)</option>
                        <option>Devolvido à família</option>
                      </select>
                      <button className="botao-secundario !min-h-11">Tirar da lista</button>
                    </form>
                  )}
                  <p className="text-xs text-slate-500">Se descartou remédios, registre também a perda no estoque do residente.</p>
                </article>
              );
            })}
          </section>
        )}

        {acesso.cadastrar && contar.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-bold">Contagem semanal dos controlados ({contar.length})</h2>
            <ul className="space-y-1">
              {contar.map((i) => (
                <li key={i.item_id}>
                  <Link href={`/estoque/${i.residente_id}#item-${i.item_id}`} className="cartao flex items-center justify-between gap-2 !py-3">
                    <span>
                      <span className="font-semibold">{i.residente_nome}</span> · {i.nome}
                    </span>
                    <span className="shrink-0 text-sm text-amber-800">
                      {i.ultima_contagem ? `última em ${new Date(i.ultima_contagem).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}` : "nunca contado"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-lg font-bold">Por residente</h2>
          <p className="text-sm text-slate-600">Toque no residente para ver o estoque dele, registrar entradas e fazer a contagem.</p>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {(residentes ?? []).map((r) => (
              <li key={r.id}>
                <Link href={`/estoque/${r.id}`} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 hover:bg-slate-50">
                  <span className="font-medium">{r.nome}</span>
                  <span className="flex items-center gap-3">
                    <span className="text-right text-sm text-slate-600">
                      {qtdItens.get(r.id) ? `${qtdItens.get(r.id)} no estoque` : "Nada no estoque"}
                      {semLigacao.get(r.id) && <span className="block text-amber-800">{semLigacao.get(r.id)} para ligar</span>}
                    </span>
                    <span className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-teal-800">Abrir ›</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </Moldura>
  );
}
