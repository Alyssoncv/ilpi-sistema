import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import BotaoImprimir from "@/components/BotaoImprimir";
import Cabecalho from "@/components/indicadores/Cabecalho";
import Moldura from "@/components/Moldura";
import { formatarTaxa, INDICADORES, mesDaUrl, nomeMes, prazoEnvio, taxa, type Indicadores } from "@/lib/indicadores";
import { exigirPerfil } from "@/lib/sessao";
import { podeIndicadores } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { diaLocal, FUSO } from "@/lib/tarefas";
import { fecharMes, registrarEnvio } from "../acoes";

type Fechado = Indicadores & {
  todos_notificados: boolean | null;
  observacao: string | null;
  fechado_em: string;
  enviado_em: string | null;
  enviado_por: string | null;
  protocolo: string | null;
  autor: { nome: string } | null;
};

/** Fechamento do mês (FORM-01): o sistema sugere, a enfermeira confere e fecha. */
export default async function MesIndicadores({
  params,
  searchParams,
}: {
  params: Promise<{ mes: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string; corrigir?: string }>;
}) {
  const perfil = await exigirPerfil();
  if (!podeIndicadores(perfil)) redirect("/");
  const { mes: url } = await params;
  const mes = mesDaUrl(url);
  if (!mes) notFound();
  const sp = await searchParams;
  const hoje = diaLocal(new Date());
  if (mes.slice(0, 7) > hoje.slice(0, 7)) notFound();
  const sb = await supabaseServidor();
  const [{ data: fech }, { data: sug }, { data: inst }] = await Promise.all([
    sb.from("indicadores_mensais").select("*, autor:perfis!indicadores_mensais_fechado_por_fkey(nome)").eq("mes", mes).maybeSingle(),
    sb.rpc("indicadores_sugeridos", { p_mes: mes }),
    sb.from("config_instituicao").select("nome, cnpj, responsavel_tecnico").maybeSingle(),
  ]);
  const fechado = fech as unknown as Fechado | null;
  const sugerido = ((sug ?? []) as Indicadores[])[0] ?? null;
  const editar = !fechado || sp.corrigir === "1";
  const emCurso = mes.slice(0, 7) === hoje.slice(0, 7);
  const valores: Indicadores | null = fechado ?? sugerido;
  const dataBr = (d: string) => d.split("-").reverse().join("/");
  const diferente = (campo: keyof Indicadores) => fechado && sugerido && fechado[campo] !== sugerido[campo];

  return (
    <Moldura perfil={perfil} atual="/indicadores">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16 print:max-w-none print:p-0">
        <div className="space-y-1 print:hidden">
          <Link href={`/indicadores?ano=${mes.slice(0, 4)}`} className="text-sm font-semibold text-teal-800">
            ← Indicadores
          </Link>
          <h1 className="text-2xl font-bold first-letter:uppercase">{nomeMes(mes)}</h1>
          <Avisos aviso={sp.aviso} erro={sp.erro} />
        </div>

        {editar && (
          <form action={fecharMes} className="cartao space-y-3 print:hidden">
            <input type="hidden" name="mes" value={url} />
            <div>
              <h2 className="text-lg font-bold">{fechado ? "Corrigir o fechamento" : "Conferir e fechar o mês"}</h2>
              <p className="text-sm text-slate-600">
                Os números já vêm do que foi registrado no sistema. Confira com a equipe, corrija se precisar e feche.
                {emCurso && <span className="font-semibold text-amber-800"> Atenção: o mês ainda não acabou.</span>}
              </p>
            </div>
            <label className="block">
              <span className="rotulo">Residentes no dia 15</span>
              <input type="number" name="residentes_dia15" min={1} className="campo max-w-32" defaultValue={valores?.residentes_dia15 ?? ""} required />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              {INDICADORES.map((i) => (
                <label key={i.campo} className="block">
                  <span className="rotulo">{i.nome}</span>
                  <input type="number" name={i.campo} min={0} className="campo max-w-32" defaultValue={valores?.[i.campo] ?? 0} required />
                  <span className="block text-xs text-slate-500">
                    {i.formula}. Vem de: {i.origem}
                    {sugerido && fechado && ` (sistema: ${sugerido[i.campo]})`}
                  </span>
                </label>
              ))}
            </div>
            <label className="block">
              <span className="rotulo">Todos os casos acima foram notificados?</span>
              <select name="todos_notificados" className="campo max-w-48" defaultValue={fechado?.todos_notificados === false ? "nao" : fechado?.todos_notificados ? "sim" : ""}>
                <option value="">Não se aplica</option>
                <option value="sim">Sim</option>
                <option value="nao">Não</option>
              </select>
            </label>
            <label className="block">
              <span className="rotulo">Observação</span>
              <textarea name="observacao" rows={2} className="campo" defaultValue={fechado?.observacao ?? ""} />
            </label>
            <button className="botao">{fechado ? "Salvar correção" : "Fechar o mês"}</button>
          </form>
        )}

        {fechado && (
          <section className="cartao space-y-3 print:hidden">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold">Lançamento no sistema estadual</h2>
              <span className="text-sm text-slate-600">Prazo: {dataBr(prazoEnvio(mes))}</span>
            </div>
            <form action={registrarEnvio} className="grid gap-3 sm:grid-cols-3">
              <input type="hidden" name="mes" value={url} />
              <label>
                <span className="rotulo">Lançado em</span>
                <input type="date" name="enviado_em" max={hoje} className="campo" defaultValue={fechado.enviado_em ?? hoje} required />
              </label>
              <label>
                <span className="rotulo">Por</span>
                <input name="enviado_por" className="campo" defaultValue={fechado.enviado_por ?? perfil.nome} />
              </label>
              <label>
                <span className="rotulo">Protocolo</span>
                <input name="protocolo" className="campo" defaultValue={fechado.protocolo ?? ""} />
              </label>
              <button className="botao-secundario sm:col-span-3 sm:justify-self-start">Anotar lançamento</button>
            </form>
            {!editar && (
              <Link href={`/indicadores/${url}?corrigir=1`} className="text-sm font-semibold text-teal-800">
                Corrigir os números
              </Link>
            )}
          </section>
        )}

        {valores && (
          <>
            <div className="flex justify-end print:hidden">
              <BotaoImprimir />
            </div>
            <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 print:rounded-none print:border-0 print:p-0">
              <Cabecalho
                inst={inst}
                titulo="Formulário de indicadores mensais"
                sub={`RDC ANVISA nº 502/2021, Anexo · Competência: ${nomeMes(mes)}${fechado ? "" : " · PRÉVIA (mês não fechado)"}`}
              />
              <p className="text-sm">
                Residentes no dia 15: <b>{valores.residentes_dia15}</b>
              </p>
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-slate-200">
                    {["Indicador", "Casos", "Taxa"].map((c) => (
                      <th key={c} className="border border-slate-300 px-2 py-1 font-semibold">{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {INDICADORES.map((i) => (
                    <tr key={i.campo}>
                      <td className="border border-slate-300 px-2 py-1">
                        {i.nome}
                        <span className="block text-xs text-slate-500">{i.formula} ÷ residentes no dia 15 × 100</span>
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center">
                        {valores[i.campo]}
                        {diferente(i.campo) && <span className="block text-xs text-amber-800 print:hidden">corrigido (sistema: {sugerido?.[i.campo]})</span>}
                      </td>
                      <td className="border border-slate-300 px-2 py-1 text-center">{formatarTaxa(taxa(valores[i.campo], valores.residentes_dia15))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {fechado && (
                <div className="space-y-1 text-sm">
                  <p>
                    Todos os casos notificados: <b>{fechado.todos_notificados === null ? "não se aplica" : fechado.todos_notificados ? "sim" : "não"}</b>
                  </p>
                  {fechado.observacao && <p>Observação: {fechado.observacao}</p>}
                  <p className="text-xs text-slate-600">
                    Fechado por {fechado.autor?.nome ?? "—"} em {new Date(fechado.fechado_em).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" })}
                    {fechado.enviado_em && ` · Lançado no sistema estadual em ${dataBr(fechado.enviado_em)}`}
                    {fechado.protocolo && ` · Protocolo ${fechado.protocolo}`}
                  </p>
                </div>
              )}
              <div className="grid grid-cols-2 gap-8 pt-10 text-center text-xs">
                <p className="border-t border-slate-500 pt-1">{inst?.responsavel_tecnico ?? "Responsável técnico(a)"}</p>
                <p className="border-t border-slate-500 pt-1">Data</p>
              </div>
            </article>
          </>
        )}
      </main>
    </Moldura>
  );
}
