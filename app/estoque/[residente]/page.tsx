import Link from "next/link";
import { notFound } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { exigirMedicacao } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { contagemPendente, DIAS_VALIDADE, diasAte, formatarQtd, modoSugerido, qtdDaDose, situacaoValidade, textoSaldo, type ResumoItem } from "@/lib/estoque";
import { NOMES_CONTROLE } from "@/lib/medicacao";
import { dataHoraLocal, diaLocal } from "@/lib/tarefas";
import BaixaLote from "@/components/estoque/BaixaLote";
import { abrirFrasco, contar, editarItem, ligarEstoque, movimentar } from "../acoes";

const NOMES_MOV: Record<string, string> = {
  entrada: "Entrada",
  saida_dose: "Dose dada",
  abertura: "Frasco aberto",
  perda: "Perda",
  devolucao: "Devolução",
  ajuste: "Ajuste",
  contagem: "Contagem",
};

interface Movimento {
  id: string;
  item_id: string;
  tipo: string;
  quantidade: number;
  origem: string | null;
  lote: string | null;
  validade: string | null;
  motivo: string | null;
  contado: number | null;
  saldo_sistema: number | null;
  criado_em: string;
  autor: { nome: string } | null;
}

export default async function EstoqueResidente({
  params,
  searchParams,
}: {
  params: Promise<{ residente: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string }>;
}) {
  const { perfil, acesso } = await exigirMedicacao();
  const { residente: id } = await params;
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: residente }, { data: resumo }, { data: presc }, { data: encerrados }] = await Promise.all([
    
    sb.from("residentes").select("id, nome, quarto").eq("id", id).maybeSingle(),
    sb.rpc("estoque_resumo"),
    sb
      .from("prescricoes")
      .select("id, medicamento, apresentacao, dose, horarios, se_necessario, estoque_item_id, qtd_por_dose")
      .eq("residente_id", id)
      .eq("status", "ativa")
      .order("medicamento"),
    sb.from("lotes_encerrados").select("movimento_id"),
  ]);
  const fechados = new Set(((encerrados ?? []) as { movimento_id: string }[]).map((e) => e.movimento_id));
  if (!residente) notFound();
  const itens = ((resumo ?? []) as ResumoItem[]).filter((i) => i.residente_id === id);
  const { data: movs } = itens.length
    ? await sb
        .from("movimentos_estoque")
        .select("id, item_id, tipo, quantidade, origem, lote, validade, motivo, contado, saldo_sistema, criado_em, autor:perfis!movimentos_estoque_registrado_por_fkey(nome)")
        .in("item_id", itens.map((i) => i.item_id))
        .order("criado_em", { ascending: false })
        .limit(200)
    : { data: [] };
  const movimentos = (movs ?? []) as unknown as Movimento[];
  const prescricoes = (presc ?? []) as { id: string; medicamento: string; apresentacao: string | null; dose: string; horarios: string[]; se_necessario: boolean; estoque_item_id: string | null; qtd_por_dose: number | null }[];
  const semLigacao = prescricoes.filter((p) => !p.estoque_item_id);
  const voltar = `/estoque/${id}`;
  const hoje = diaLocal(new Date());

  return (
    <Moldura perfil={perfil} atual="/estoque">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <Link href="/estoque" className="text-sm font-semibold text-teal-800">
          ← Estoque
        </Link>
        <header>
          <h1 className="text-2xl font-bold">Estoque de {residente.nome}</h1>
          {residente.quarto && <p className="text-slate-600">Quarto {residente.quarto}</p>}
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        {acesso.cadastrar && semLigacao.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-bold">Remédios sem estoque ligado ({semLigacao.length})</h2>
            <p className="text-sm text-slate-600">Ligue cada remédio em uso ao estoque para o sistema descontar as doses e avisar quando estiver acabando.</p>
            {semLigacao.map((p) => {
              const modo = modoSugerido(p.dose, p.apresentacao);
              return (
                <form key={p.id} action={ligarEstoque} className="cartao grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="prescricao" value={p.id} />
                  <input type="hidden" name="voltar" value={voltar} />
                  <p className="font-semibold sm:col-span-2">
                    {p.medicamento} {p.apresentacao} <span className="font-normal text-slate-600">· {p.dose}</span>
                  </p>
                  <label>
                    <span className="rotulo">Item do estoque</span>
                    <select name="item" className="campo" defaultValue="novo">
                      <option value="novo">Novo item</option>
                      {itens.map((i) => (
                        <option key={i.item_id} value={i.item_id}>
                          Usar: {i.nome}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span className="rotulo">Nome do item (se novo)</span>
                    <input name="nome" className="campo" defaultValue={`${p.medicamento}${p.apresentacao ? ` ${p.apresentacao}` : ""}`} />
                  </label>
                  <label>
                    <span className="rotulo">Como contar</span>
                    <select name="modo" className="campo" defaultValue={modo}>
                      <option value="unidade">Por unidade (comprimido, cápsula, sachê)</option>
                      <option value="frasco">Por frasco (gotas, xarope, pomada)</option>
                    </select>
                  </label>
                  <label>
                    <span className="rotulo">Quanto sai por dose</span>
                    <input name="qtd_por_dose" className="campo" inputMode="decimal" defaultValue={modo === "unidade" ? formatarQtd(qtdDaDose(p.dose) ?? 1) : ""} />
                    <span className="mt-1 block text-xs text-slate-500">Meio comprimido = 0,5. Por frasco: deixe vazio.</span>
                  </label>
                  <button className="botao-secundario sm:col-span-2">Ligar ao estoque</button>
                </form>
              );
            })}
          </section>
        )}

        {itens.length === 0 && <p className="cartao text-slate-600">Nenhum remédio no estoque deste residente ainda.</p>}

        {itens.map((i) => {
          const historico = movimentos.filter((m) => m.item_id === i.item_id);
          const val = situacaoValidade(i.proxima_validade, hoje);
          const lotesAbertos = historico
            .filter((m) => m.tipo === "entrada" && !!m.validade && !fechados.has(m.id) && (diasAte(m.validade!, hoje) ?? 999) <= DIAS_VALIDADE)
            .sort((a, b) => a.validade!.localeCompare(b.validade!));
          const prescsDoItem = prescricoes.filter((p) => p.estoque_item_id === i.item_id);
          return (
            <article key={i.item_id} id={`item-${i.item_id}`} className={`cartao space-y-3 border-l-4 ${i.pedir ? "border-l-rose-600" : "border-l-emerald-500"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-lg font-semibold">{i.nome}</p>
                  <p className={i.pedir ? "font-semibold text-rose-700" : "text-slate-700"}>
                    {textoSaldo(i)}
                    {i.pedir && " · pedir"}
                  </p>
                  {i.modo === "unidade" && i.consumo_dia > 0 && (
                    <p className="text-sm text-slate-500">Gasta {formatarQtd(i.consumo_dia)} por dia</p>
                  )}
                  {prescsDoItem.length > 0 && (
                    <p className="text-sm text-slate-500">
                      Receita: {prescsDoItem.map((p) => `${p.dose}${p.se_necessario ? " se necessário" : ` às ${p.horarios.map((h) => h.slice(0, 5)).join(", ")}`}`).join("; ")}
                    </p>
                  )}
                  {!i.em_uso && <p className="text-sm text-slate-500">Sem receita ativa usando este item.</p>}
                </div>
                <div className="flex flex-col items-end gap-1">
                  {i.controle !== "nenhum" && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">{NOMES_CONTROLE[i.controle]}</span>
                  )}
                  {val && (
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${val === "vencido" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-900"}`}>
                      {val === "vencido" ? "Lote vencido" : `Vence ${i.proxima_validade?.split("-").reverse().join("/")}`}
                    </span>
                  )}
                  {contagemPendente(i, new Date()) && <span className="text-xs font-semibold text-amber-800">Contagem semanal pendente</span>}
                </div>
              </div>

              {lotesAbertos.map((l) => {
                const d = diasAte(l.validade!, hoje) ?? 0;
                const vencido = d < 0;
                return (
                  <div key={l.id} className={`space-y-2 rounded-xl border p-3 ${vencido ? "border-rose-300 bg-rose-50" : "border-amber-300 bg-amber-50"}`}>
                    <p className={`font-semibold ${vencido ? "text-rose-800" : "text-amber-900"}`}>
                      {vencido ? "Lote vencido" : `Vence em ${d} dias`}: {l.lote ? `lote ${l.lote}, ` : ""}validade {l.validade!.split("-").reverse().join("/")} · entraram {formatarQtd(l.quantidade)}
                    </p>
                    <p className="text-sm text-slate-700">
                      {vencido ? "Retire do armário e descarte ou devolva. Depois registre a baixa aqui." : "Use este lote primeiro."}
                    </p>
                    {acesso.cadastrar && vencido && (
                      <BaixaLote movimento={l.id} sugerido={Math.min(Number(l.quantidade), i.saldo)} unidade={i.modo === "frasco" ? "frascos" : "unidades"} voltar={voltar} />
                    )}
                  </div>
                );
              })}

              <div className="flex flex-wrap gap-2">
                {i.modo === "frasco" && acesso.darDose && (
                  <form action={abrirFrasco}>
                    <input type="hidden" name="item" value={i.item_id} />
                    <input type="hidden" name="voltar" value={voltar} />
                    <button className="botao-secundario !min-h-11">Abri um frasco novo</button>
                  </form>
                )}
              </div>

              {acesso.cadastrar && (
                <div className="grid items-start gap-2 sm:grid-cols-3">
                  <details className="rounded-xl border border-slate-200 p-3">
                    <summary className="cursor-pointer font-semibold">Entrada</summary>
                    <form action={movimentar} className="mt-2 space-y-2">
                      <input type="hidden" name="item" value={i.item_id} />
                      <input type="hidden" name="tipo" value="entrada" />
                      <input type="hidden" name="voltar" value={voltar} />
                      <label className="block">
                        <span className="rotulo">Quantidade ({i.modo === "frasco" ? "frascos" : "unidades"})</span>
                        <input name="quantidade" className="campo" inputMode="decimal" required />
                      </label>
                      <label className="block">
                        <span className="rotulo">Veio de</span>
                        <select name="origem" className="campo" defaultValue="familia">
                          <option value="familia">Família</option>
                          <option value="farmacia">Farmácia</option>
                          <option value="outro">Outro</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="rotulo">Lote (opcional)</span>
                        <input name="lote" className="campo" />
                      </label>
                      <label className="block">
                        <span className="rotulo">Validade (opcional)</span>
                        <input name="validade" type="date" className="campo" min={hoje} />
                        <span className="text-xs text-slate-500">Remédio vencido não entra. Menos de {DIAS_VALIDADE} dias para vencer gera aviso.</span>
                      </label>
                      <button className="botao w-full">Registrar entrada</button>
                    </form>
                  </details>
                  <details className="rounded-xl border border-slate-200 p-3">
                    <summary className="cursor-pointer font-semibold">Perda ou devolução</summary>
                    <form action={movimentar} className="mt-2 space-y-2">
                      <input type="hidden" name="item" value={i.item_id} />
                      <input type="hidden" name="voltar" value={voltar} />
                      <label className="block">
                        <span className="rotulo">Tipo</span>
                        <select name="tipo" className="campo">
                          <option value="perda">Perda (caiu, vencido, estragou)</option>
                          <option value="devolucao">Devolução à família</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="rotulo">Quantidade</span>
                        <input name="quantidade" className="campo" inputMode="decimal" required />
                      </label>
                      <label className="block">
                        <span className="rotulo">Motivo</span>
                        <input name="motivo" className="campo" required />
                      </label>
                      <button className="botao-secundario w-full">Registrar saída</button>
                    </form>
                  </details>
                  <details className="rounded-xl border border-slate-200 p-3" open={contagemPendente(i, new Date())}>
                    <summary className="cursor-pointer font-semibold">Contagem</summary>
                    <form action={contar} className="mt-2 space-y-2">
                      <input type="hidden" name="item" value={i.item_id} />
                      <input type="hidden" name="voltar" value={voltar} />
                      <p className="text-xs text-slate-500">Conte o que tem no armário. Se não bater com o sistema, explique o motivo.</p>
                      <label className="block">
                        <span className="rotulo">Quanto tem de fato</span>
                        <input name="contado" className="campo" inputMode="decimal" required />
                      </label>
                      <label className="block">
                        <span className="rotulo">Motivo da diferença (se houver)</span>
                        <input name="motivo" className="campo" />
                      </label>
                      <button className="botao-secundario w-full">Registrar contagem</button>
                    </form>
                  </details>
                </div>
              )}

              <details>
                <summary className="cursor-pointer text-sm font-semibold text-slate-600">Histórico ({historico.length})</summary>
                <ul className="mt-2 space-y-1 text-sm">
                  {historico.map((m) => (
                    <li key={m.id}>
                      <span className="tabular-nums text-slate-500">{dataHoraLocal(m.criado_em)}</span> · {NOMES_MOV[m.tipo]}{" "}
                      <span className={`font-semibold tabular-nums ${m.quantidade < 0 ? "text-rose-700" : "text-emerald-700"}`}>
                        {m.quantidade > 0 ? "+" : ""}
                        {formatarQtd(Number(m.quantidade))}
                      </span>
                      {m.tipo === "contagem" && m.contado !== null && ` (contado ${formatarQtd(Number(m.contado))}, sistema ${formatarQtd(Number(m.saldo_sistema))})`}
                      {m.origem && ` · ${m.origem === "familia" ? "família" : m.origem === "farmacia" ? "farmácia" : m.origem}`}
                      {m.lote && ` · lote ${m.lote}`}
                      {m.validade && ` · val. ${m.validade.split("-").reverse().join("/")}`}
                      {m.motivo && ` · ${m.motivo}`}
                      {m.autor && <span className="text-slate-500"> · {m.autor.nome}</span>}
                    </li>
                  ))}
                </ul>
              </details>

              {acesso.cadastrar && (
                <details>
                  <summary className="cursor-pointer text-sm text-slate-600 underline">Editar item</summary>
                  <form action={editarItem} className="mt-2 grid gap-2 sm:grid-cols-3 sm:items-end">
                    <input type="hidden" name="item" value={i.item_id} />
                    <input type="hidden" name="voltar" value={voltar} />
                    <label>
                      <span className="rotulo">Nome</span>
                      <input name="nome" className="campo" defaultValue={i.nome} />
                    </label>
                    <label>
                      <span className="rotulo">Avisar quantos dias antes</span>
                      <input name="dias_aviso" className="campo" inputMode="numeric" defaultValue={i.dias_aviso} />
                    </label>
                    <label className="flex min-h-11 items-center gap-2">
                      <input type="checkbox" name="ativo" defaultChecked className="h-5 w-5" /> Ativo
                    </label>
                    <button className="botao-secundario sm:col-span-3">Salvar</button>
                  </form>
                </details>
              )}
            </article>
          );
        })}
      </main>
    </Moldura>
  );
}
