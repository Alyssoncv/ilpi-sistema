import Link from "next/link";
import { redirect } from "next/navigation";
import BotaoImprimir from "@/components/BotaoImprimir";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha, veProntuario } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { cobertura, COR_STATUS, NOMES_STATUS, statusVacina, VACINAS, type RegistroVacina } from "@/lib/vacinas";
import { diaLocal, FUSO } from "@/lib/tarefas";

/** Planilha de cobertura vacinal da ILPI (modelo da casa), na tela e para imprimir. */
export default async function Vacinacao() {
  const perfil = await exigirPerfil();
  if (!veProntuario(perfil) && !podeEditarFicha(perfil)) redirect("/");
  const hoje = diaLocal(new Date());
  const sb = await supabaseServidor();
  const [{ data: residentes }, { data: regs }, { data: cads }, { data: inst }] = await Promise.all([
    sb.from("residentes").select("id, nome, quarto, data_nascimento").eq("ativo", true).order("nome"),
    sb.from("vacinas_registros").select("residente_id, vacina, situacao, data, outra_nome"),
    sb.from("vacinas_caderneta").select("residente_id, conferida_em"),
    sb.from("config_instituicao").select("nome, cnpj").maybeSingle(),
  ]);
  const porRes = new Map<string, (RegistroVacina & { outra_nome: string | null })[]>();
  for (const r of (regs ?? []) as (RegistroVacina & { residente_id: string; outra_nome: string | null })[]) porRes.set(r.residente_id, [...(porRes.get(r.residente_id) ?? []), r]);
  const cad = new Map((cads ?? []).map((c) => [c.residente_id, c.conferida_em as string]));
  const lista = residentes ?? [];
  const colunas = VACINAS.filter((v) => v.id !== "outra");
  const dataBr = (d: string | null | undefined) => (d ? d.split("-").reverse().join("/") : "");
  const ultimaAtual = (rid: string) => [...(porRes.get(rid) ?? [])].sort((a, b) => b.data.localeCompare(a.data))[0]?.data ?? null;

  return (
    <Moldura perfil={perfil} atual="/vacinas">
      <main className="mx-auto max-w-6xl space-y-4 p-4 pb-16 print:max-w-none print:p-0">
        <style>{"@media print { @page { size: A4 landscape; margin: 10mm; } }"}</style>
        <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
          <div>
            <h1 className="text-2xl font-bold">Vacinação</h1>
            <p className="text-slate-600">Toque no residente para ver a carteira e registrar. RDC 502/2021, art. 39.</p>
          </div>
          <BotaoImprimir />
        </div>

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-5 print:hidden">
          {colunas.map((v) => {
            const c = cobertura(v.id, lista.map((r) => porRes.get(r.id) ?? []), hoje);
            return (
              <div key={v.id} className="cartao">
                <p className="text-sm text-slate-600">{v.nome}</p>
                <p className={`text-2xl font-bold ${c !== null && c < 90 ? "text-rose-700" : "text-teal-800"}`}>{c === null ? "—" : `${c}%`}</p>
              </div>
            );
          })}
        </section>

        <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 print:rounded-none print:border-0 print:p-0">
          <header className="flex items-center gap-3 border-b-2 border-slate-400 pb-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-instituicao.jpeg" alt="" className="h-14 w-14 object-contain" />
            <div>
              <p className="font-bold">
                {inst?.nome ?? "ILPI"}
                {inst?.cnpj && <span className="font-normal text-slate-600"> · CNPJ {inst.cnpj}</span>}
              </p>
              <p className="text-lg font-bold uppercase">Planilha de cobertura vacinal da ILPI</p>
              <p className="text-xs text-slate-600">RDC ANVISA nº 502/2021, art. 39 · Posição em {dataBr(hoje)}</p>
            </div>
          </header>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-200">
                  {["Residente", "Nascimento", ...colunas.map((v) => v.nome), "Outra (UBS)", "Caderneta conferida", "Última atualização"].map((c) => (
                    <th key={c} className="border border-slate-300 px-1.5 py-1 font-semibold">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lista.map((r) => {
                  const regsR = porRes.get(r.id) ?? [];
                  const outras = regsR.filter((x) => x.vacina === "outra" && x.situacao === "aplicada");
                  return (
                    <tr key={r.id} className="break-inside-avoid">
                      <td className="border border-slate-300 px-1.5 py-1">
                        <Link href={`/vacinas/${r.id}`} className="font-semibold text-teal-800 underline print:text-slate-900 print:no-underline">
                          {r.nome}
                        </Link>
                      </td>
                      <td className="border border-slate-300 px-1.5 py-1">{dataBr(r.data_nascimento)}</td>
                      {colunas.map((v) => {
                        const s = statusVacina(v.id, regsR, hoje);
                        return (
                          <td key={v.id} className="border border-slate-300 px-1.5 py-1">
                            <span className={`rounded px-1 ${COR_STATUS[s.status]}`}>{s.data ? dataBr(s.data) : NOMES_STATUS[s.status]}</span>
                            {s.data && s.status !== "em_dia" && s.status !== "registrada" && <span className="block text-[10px]">{NOMES_STATUS[s.status]}</span>}
                          </td>
                        );
                      })}
                      <td className="border border-slate-300 px-1.5 py-1">{outras.map((o) => `${o.outra_nome} (${dataBr(o.data)})`).join(", ")}</td>
                      <td className="border border-slate-300 px-1.5 py-1">{cad.has(r.id) ? `S · ${dataBr(cad.get(r.id))}` : "N"}</td>
                      <td className="border border-slate-300 px-1.5 py-1">{dataBr(ultimaAtual(r.id))}</td>
                    </tr>
                  );
                })}
                <tr className="bg-slate-100 font-semibold">
                  <td className="border border-slate-300 px-1.5 py-1" colSpan={2}>
                    Cobertura (%)
                  </td>
                  {colunas.map((v) => {
                    const c = cobertura(v.id, lista.map((r) => porRes.get(r.id) ?? []), hoje);
                    return (
                      <td key={v.id} className="border border-slate-300 px-1.5 py-1">{c === null ? "" : `${c}%`}</td>
                    );
                  })}
                  <td className="border border-slate-300" colSpan={3} />
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-600">
            Gripe: em dia se tomou nos últimos 12 meses. Covid-19: em dia se tomou nos últimos 6 meses. dT: em dia nos últimos 10 anos. Demais: dose registrada. Recusa e contraindicação não contam na cobertura. Indicação, número de doses e intervalos mudam: confirme na UBS e no calendário do PNI.
          </p>
          <p className="text-xs text-slate-500">Gerada em {new Date().toLocaleString("pt-BR", { timeZone: FUSO })}.</p>
        </article>
      </main>
    </Moldura>
  );
}
