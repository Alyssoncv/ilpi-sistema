import Link from "next/link";
import { redirect } from "next/navigation";
import BotaoImprimir from "@/components/BotaoImprimir";
import Cabecalho from "@/components/indicadores/Cabecalho";
import Moldura from "@/components/Moldura";
import {
  faltasSentinela,
  formatarTaxa,
  INDICADORES,
  nomeMes,
  NOMES_SITUACAO,
  prazoEnvio,
  situacaoMes,
  somaAno,
  taxa,
  TIPOS_SENTINELA,
  type Comunicacao,
  type Indicadores,
  type SituacaoMes,
  type TipoSentinela,
} from "@/lib/indicadores";
import { exigirPerfil } from "@/lib/sessao";
import { podeIndicadores } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { diaLocal, FUSO } from "@/lib/tarefas";

const COR: Record<SituacaoMes, string> = {
  aberto: "bg-slate-100 text-slate-700",
  atrasado: "bg-rose-100 text-rose-800",
  fechado: "bg-amber-100 text-amber-900",
  enviado: "bg-teal-100 text-teal-800",
};

type Mes = Indicadores & { mes: string; enviado_em: string | null; protocolo: string | null };
type Evento = {
  id: string;
  tipo: TipoSentinela;
  ocorrido_em: string;
  local: string | null;
  descricao: string | null;
  conduta: string | null;
  encaminhamento: string | null;
  comunicacoes: Record<string, Comunicacao> | null;
  residente: { nome: string } | null;
};

/** Indicadores da RDC 502: meses do ano, eventos sentinela e consolidado anual (FORM-03). */
export default async function PaginaIndicadores({ searchParams }: { searchParams: Promise<{ ano?: string }> }) {
  const perfil = await exigirPerfil();
  if (!podeIndicadores(perfil)) redirect("/");
  const hoje = diaLocal(new Date());
  const anoAtual = Number(hoje.slice(0, 4));
  const sp = await searchParams;
  const ano = /^\d{4}$/.test(sp.ano ?? "") ? Number(sp.ano) : hoje.slice(5, 7) === "01" ? anoAtual - 1 : anoAtual;
  const sb = await supabaseServidor();
  const [{ data: fechados }, { data: eventos }, { data: inst }] = await Promise.all([
    sb.from("indicadores_mensais").select("*").gte("mes", `${ano}-01-01`).lte("mes", `${ano}-12-01`).order("mes"),
    sb
      .from("eventos_sentinela")
      .select("id, tipo, ocorrido_em, local, descricao, conduta, encaminhamento, comunicacoes, residente:residentes(nome)")
      .gte("ocorrido_em", `${ano}-01-01T00:00:00-03:00`)
      .lt("ocorrido_em", `${ano + 1}-01-01T00:00:00-03:00`)
      .order("ocorrido_em", { ascending: false }),
    sb.from("config_instituicao").select("nome, cnpj").maybeSingle(),
  ]);
  const porMes = new Map(((fechados ?? []) as Mes[]).map((m) => [m.mes, m]));
  const ultimoMes = ano < anoAtual ? 12 : Number(hoje.slice(5, 7));
  const meses = Array.from({ length: ultimoMes }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}-01`).reverse();
  const lista = (eventos ?? []) as unknown as Evento[];
  const fechadosAno = [...porMes.values()];
  const total = somaAno(fechadosAno);
  const nomeCurto = (m: string) => { const n = nomeMes(m); return n[0].toUpperCase() + n.slice(1).replace(" de ", "/"); };
  const quando = (t: string) => new Date(t).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" });

  return (
    <Moldura perfil={perfil} atual="/indicadores">
      <main className="mx-auto max-w-6xl space-y-4 p-4 pb-16 print:max-w-none print:p-0">
        <style>{"@media print { @page { size: A4 landscape; margin: 10mm; } }"}</style>
        <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
          <div>
            <h1 className="text-2xl font-bold">Indicadores RDC 502</h1>
            <p className="text-slate-600">
              Feche cada mês e lance no sistema estadual até o dia 10 do mês seguinte. Eventos sentinela: notificar a vigilância na hora.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link href={`/indicadores?ano=${ano - 1}`} className="botao-secundario">← {ano - 1}</Link>
            {ano < anoAtual && <Link href={`/indicadores?ano=${ano + 1}`} className="botao-secundario">{ano + 1} →</Link>}
          </div>
        </div>

        <section className="space-y-2 print:hidden">
          <h2 className="text-lg font-bold">Meses de {ano}</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {meses.map((m) => {
              const f = porMes.get(m) ?? null;
              const s = situacaoMes(m, hoje, f);
              const emCurso = m.slice(0, 7) === hoje.slice(0, 7);
              return (
                <Link key={m} href={`/indicadores/${m.slice(0, 7)}`} className="cartao flex items-center justify-between gap-2 hover:border-teal-600">
                  <span>
                    <span className="font-bold">{nomeCurto(m)}</span>
                    <span className="block text-xs text-slate-500">
                      {emCurso ? "Mês em andamento" : f?.protocolo ? `Protocolo ${f.protocolo}` : `Prazo ${prazoEnvio(m).split("-").reverse().join("/")}`}
                    </span>
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${emCurso && !f ? COR.aberto : COR[s]}`}>
                    {emCurso && !f ? "Em andamento" : NOMES_SITUACAO[s]}
                  </span>
                </Link>
              );
            })}
          </div>
        </section>

        <section className="space-y-2 print:hidden">
          <h2 className="text-lg font-bold">Eventos sentinela de {ano}</h2>
          <p className="text-sm text-slate-600">
            Abrem sozinhos quando alguém registra a intercorrência “Queda com lesão” ou “Tentativa de suicídio” no prontuário.
          </p>
          {lista.length === 0 && <p className="cartao text-slate-600">Nenhum evento sentinela no ano.</p>}
          {lista.map((e) => {
            const falta = faltasSentinela(e);
            return (
              <Link key={e.id} href={`/indicadores/sentinela/${e.id}`} className="cartao flex flex-wrap items-center justify-between gap-2 hover:border-teal-600">
                <span>
                  <span className="font-bold">{TIPOS_SENTINELA[e.tipo]}</span> · {e.residente?.nome}
                  <span className="block text-xs text-slate-500">{quando(e.ocorrido_em)}</span>
                </span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${falta.length ? "bg-rose-100 text-rose-800" : "bg-teal-100 text-teal-800"}`}>
                  {falta.length ? `Falta: ${falta.join(", ")}` : "Notificação completa"}
                </span>
              </Link>
            );
          })}
        </section>

        <div className="flex items-center justify-between gap-2 pt-2 print:hidden">
          <h2 className="text-lg font-bold">Consolidado do ano (FORM-03)</h2>
          <BotaoImprimir />
        </div>
        <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 print:rounded-none print:border-0 print:p-0">
          <Cabecalho
            inst={inst}
            titulo={`Consolidado anual dos indicadores · ${ano}`}
            sub="RDC ANVISA nº 502/2021, art. 60 e Anexo · Taxa = casos ÷ residentes no dia 15 × 100"
          />
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-200">
                  {["Mês", "Residentes dia 15", ...INDICADORES.map((i) => i.nome), "Lançado em"].map((c) => (
                    <th key={c} className="border border-slate-300 px-1.5 py-1 font-semibold">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, "0")}-01`).map((m) => {
                  const f = porMes.get(m);
                  return (
                    <tr key={m}>
                      <td className="border border-slate-300 px-1.5 py-1">{nomeCurto(m)}</td>
                      <td className="border border-slate-300 px-1.5 py-1 text-center">{f?.residentes_dia15 ?? "—"}</td>
                      {INDICADORES.map((i) => (
                        <td key={i.campo} className="border border-slate-300 px-1.5 py-1 text-center">
                          {f ? (
                            <>
                              {f[i.campo]} <span className="text-slate-500">({formatarTaxa(taxa(f[i.campo], f.residentes_dia15))})</span>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                      ))}
                      <td className="border border-slate-300 px-1.5 py-1 text-center">{f?.enviado_em ? f.enviado_em.split("-").reverse().join("/") : "—"}</td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-100 font-semibold">
                  <td className="border border-slate-300 px-1.5 py-1">Total do ano</td>
                  <td className="border border-slate-300 px-1.5 py-1 text-center">média {total.media_residentes || "—"}</td>
                  {INDICADORES.map((i) => (
                    <td key={i.campo} className="border border-slate-300 px-1.5 py-1 text-center">
                      {fechadosAno.length ? (
                        <>
                          {total[i.campo]} <span className="font-normal text-slate-500">({formatarTaxa(taxa(total[i.campo], total.residentes_dia15))})</span>
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                  ))}
                  <td className="border border-slate-300 px-1.5 py-1 text-center">{fechadosAno.length}/12 meses</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-600">
            Taxa do ano = total de casos ÷ soma dos residentes no dia 15 de cada mês fechado × 100. Eventos sentinela no ano: {lista.length}.
          </p>
          <div className="grid grid-cols-2 gap-8 pt-10 text-center text-xs">
            <p className="border-t border-slate-500 pt-1">Responsável técnico(a)</p>
            <p className="border-t border-slate-500 pt-1">Data</p>
          </div>
        </article>
      </main>
    </Moldura>
  );
}
