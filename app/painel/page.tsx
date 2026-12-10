import Link from "next/link";
import Moldura from "@/components/Moldura";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { diaLocal, horaLocal, limitesDoDia, primeiraMaiuscula, situacao } from "@/lib/tarefas";
import { NOMES_STATUS, type StatusTarefa } from "@/lib/tipos";
import { situacaoDose, type Dose } from "@/lib/medicacao";
import { gerarTarefas } from "./acoes";

interface Linha {
  id: string;
  titulo: string;
  prazo: string;
  tolerancia_min: number;
  status: StatusTarefa;
  area_id: string;
  area: { nome: string } | null;
  residente: { nome: string } | null;
}

const COR_STATUS: Record<string, string> = {
  pendente: "bg-slate-100 text-slate-700",
  atrasada: "bg-rose-100 text-rose-800",
  realizada: "bg-sky-100 text-sky-800",
  nao_realizada: "bg-orange-100 text-orange-800",
  aprovada: "bg-emerald-100 text-emerald-800",
  devolvida: "bg-amber-100 text-amber-900",
};

export default async function Painel({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string; area?: string; aviso?: string }>;
}) {
  const perfil = await exigirPerfil(GESTORES);
  const sp = await searchParams;
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia! : diaLocal(new Date());
  const { inicio, fim } = limitesDoDia(dia);
  const sb = await supabaseServidor();

  const [{ data: tarefasBrutas }, { data: areas }, { data: dosesBrutas }, { count: aguardandoAprovacao }] = await Promise.all([
    sb
      .from("tarefas")
      .select("id, titulo, prazo, tolerancia_min, status, area_id, area:areas(nome), residente:residentes(nome)")
      .gte("prazo", inicio)
      .lt("prazo", fim)
      .order("prazo"),
    sb.from("areas").select("id, nome").eq("ativa", true).order("nome"),
    sb.rpc("doses_do_dia", { p_dia: dia }),
    sb.from("prescricoes").select("id", { count: "exact", head: true }).eq("status", "aguardando"),
  ]);
  const doses = (dosesBrutas ?? []) as Dose[];
  const todas = (tarefasBrutas ?? []) as unknown as Linha[];
  const tarefas = sp.area ? todas.filter((t) => t.area_id === sp.area) : todas;
  const agora = new Date();
  const atrasada = (t: Linha) => situacao(t, agora) === "atrasada";

  const aConferir = tarefas.filter((t) => t.status === "realizada" || t.status === "nao_realizada");
  const resumo = (areas ?? []).map((a) => {
    const da = todas.filter((t) => t.area_id === a.id);
    return {
      ...a,
      total: da.length,
      feitas: da.filter((t) => ["realizada", "aprovada"].includes(t.status)).length,
      atrasadas: da.filter(atrasada).length,
    };
  });

  const ehHoje = dia === diaLocal(agora);
  const dataTitulo = primeiraMaiuscula(
    new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" }).format(
      new Date(`${dia}T12:00:00-03:00`),
    ),
  );
  const totalFeitas = todas.filter((t) => ["realizada", "aprovada"].includes(t.status)).length;
  const totalAtrasadas = todas.filter(atrasada).length;

  return (
    <Moldura perfil={perfil} atual="/painel">
      <main className="mx-auto max-w-5xl space-y-6 p-4 pb-16">
        <header>
          <h1 className="text-2xl font-bold">{ehHoje ? "Painel de hoje" : "Painel do dia"}</h1>
          <p className="text-slate-600">
            {dataTitulo}
            {todas.length > 0 && ` · ${totalFeitas} de ${todas.length} feitas`}
            {totalAtrasadas > 0 && (
              <span className="font-semibold text-rose-700"> · {plural(totalAtrasadas, "atrasada", "atrasadas")}</span>
            )}
          </p>
        </header>

        <form className="flex flex-wrap items-end gap-3">
          <label>
            <span className="rotulo">Dia</span>
            <input type="date" name="dia" defaultValue={dia} className="campo" />
          </label>
          <label>
            <span className="rotulo">Área</span>
            <select name="area" defaultValue={sp.area ?? ""} className="campo">
              <option value="">Todas</option>
              {(areas ?? []).map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nome}
                </option>
              ))}
            </select>
          </label>
          <button className="botao-secundario">Ver</button>
        </form>

        {sp.aviso && <p className="rounded-lg bg-sky-50 p-3 text-sky-900">{sp.aviso}</p>}

        {(doses.length > 0 || (aguardandoAprovacao ?? 0) > 0) && (
          <section className="grid gap-3 sm:grid-cols-2">
            {doses.length > 0 && (
              <Link href="/medicacao" className="cartao">
                <p className="text-sm font-semibold text-slate-600">Medicação</p>
                <p className="text-2xl font-bold tabular-nums">
                  {doses.filter((d) => d.resultado).length}/{doses.length}
                </p>
                <p className="text-xs text-slate-500">doses registradas</p>
                {(() => {
                  const n = doses.filter((d) => situacaoDose(d, agora) === "atrasada").length;
                  return n > 0 && <p className="mt-1 text-sm font-semibold text-rose-700">{plural(n, "atrasada", "atrasadas")}</p>;
                })()}
                {doses.some((d) => d.resultado && d.resultado !== "dado") && (
                  <p className="mt-1 text-sm text-amber-800">
                    {plural(doses.filter((d) => d.resultado && d.resultado !== "dado").length, "recusada ou não dada", "recusadas ou não dadas")}
                  </p>
                )}
              </Link>
            )}
            {(aguardandoAprovacao ?? 0) > 0 && (
              <Link href="/receitas" className="cartao">
                <p className="text-sm font-semibold text-slate-600">Receitas</p>
                <p className="text-2xl font-bold tabular-nums">{aguardandoAprovacao}</p>
                <p className="text-xs text-slate-500">aguardando aprovação da enfermeira</p>
              </Link>
            )}
          </section>
        )}

        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {resumo
            .filter((a) => a.total > 0)
            .map((a) => (
              <Link key={a.id} href={`/painel?dia=${dia}&area=${a.id}`} className="cartao">
                <p className="text-sm font-semibold text-slate-600">{a.nome}</p>
                <p className="text-2xl font-bold tabular-nums">
                  {a.feitas}/{a.total}
                </p>
                <p className="text-xs text-slate-500">feitas</p>
                {a.atrasadas > 0 && <p className="mt-1 text-sm font-semibold text-rose-700">{plural(a.atrasadas, "atrasada", "atrasadas")}</p>}
              </Link>
            ))}
        </section>

        {todas.length === 0 && (
          <div className="cartao space-y-3 text-center">
            <p className="text-slate-600">Nenhuma tarefa para este dia.</p>
            <form action={gerarTarefas}>
              <input type="hidden" name="dia" value={dia} />
              <button className="botao">Gerar tarefas do dia pelos modelos</button>
            </form>
          </div>
        )}

        {aConferir.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-bold">Aguardando sua conferência ({aConferir.length})</h2>
            <ul className="space-y-2">
              {aConferir.map((t) => (
                <li key={t.id}>
                  <Link href={`/painel/tarefa/${t.id}`} className="cartao flex items-center justify-between gap-3">
                    <span>
                      <span className="font-semibold">{t.titulo}</span>
                      <span className="block text-sm text-slate-600">
                        {[t.area?.nome, t.residente?.nome].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${COR_STATUS[t.status]}`}>
                      {t.status === "nao_realizada" ? "Não realizada" : "Ver foto"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {tarefas.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-bold">Todas as tarefas do dia ({tarefas.length})</h2>
            {/* No celular: cartões, mais fáceis de ler do que uma tabela apertada. */}
            <ul className="space-y-2 md:hidden">
              {tarefas.map((t) => {
                const chave = atrasada(t) ? "atrasada" : t.status;
                return (
                  <li key={t.id}>
                    <Link href={`/painel/tarefa/${t.id}`} className="cartao flex items-start justify-between gap-3 !p-3">
                      <span className="min-w-0">
                        <span className="block font-semibold">{t.titulo}</span>
                        <span className="block text-sm text-slate-600">
                          {[t.residente?.nome, t.area?.nome].filter(Boolean).join(" · ")}
                        </span>
                        <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${COR_STATUS[chave]}`}>
                          {chave === "atrasada" ? "Atrasada" : NOMES_STATUS[t.status]}
                        </span>
                      </span>
                      <span className="shrink-0 text-lg font-bold tabular-nums">{horaLocal(t.prazo)}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="hidden overflow-x-auto rounded-2xl border border-slate-200 bg-white md:block">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="p-3">Hora</th>
                    <th className="p-3">Tarefa</th>
                    <th className="p-3">Área</th>
                    <th className="p-3">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {tarefas.map((t) => {
                    const chave = atrasada(t) ? "atrasada" : t.status;
                    return (
                      <tr key={t.id} className="border-t border-slate-100">
                        <td className="p-3 tabular-nums">{horaLocal(t.prazo)}</td>
                        <td className="p-3">
                          <Link href={`/painel/tarefa/${t.id}`} className="font-medium text-teal-800 underline">
                            {t.titulo}
                          </Link>
                          {t.residente && <span className="block text-slate-500">{t.residente.nome}</span>}
                        </td>
                        <td className="p-3">{t.area?.nome}</td>
                        <td className="p-3">
                          <span className={`rounded-full px-2 py-1 text-xs font-semibold ${COR_STATUS[chave]}`}>
                            {chave === "atrasada" ? "Atrasada" : NOMES_STATUS[t.status]}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </main>
    </Moldura>
  );
}

function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}
