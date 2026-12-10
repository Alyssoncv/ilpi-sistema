import Link from "next/link";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { acessoMedicacao, exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { janelaTurno, nomeTurno, passagemAtual, SINAIS, turnoVizinho, type Turno } from "@/lib/prontuario";
import { NOMES_RESULTADO, type Dose } from "@/lib/medicacao";
import { NOMES_STATUS, type StatusTarefa } from "@/lib/tipos";
import { dataHoraLocal, diaLocal, horaLocal } from "@/lib/tarefas";
import { adicionarNota, confirmarLeitura } from "./acoes";

function Bloco({ titulo, vazio, children, qtd }: { titulo: string; vazio: string; qtd: number; children: React.ReactNode }) {
  return (
    <section className="cartao space-y-2">
      <h2 className="font-bold">
        {titulo} {qtd > 0 && <span className="text-slate-500">({qtd})</span>}
      </h2>
      {qtd === 0 ? <p className="text-sm text-slate-500">{vazio}</p> : <ul className="space-y-1.5 text-sm">{children}</ul>}
    </section>
  );
}

export default async function Passagem({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string; turno?: string; aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil();
  const med = acessoMedicacao(perfil);
  const sp = await searchParams;
  const atual = passagemAtual(new Date());
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia! : atual.dia;
  const turno: Turno = sp.turno === "diurno" || sp.turno === "noturno" ? sp.turno : atual.turno;
  const { inicio, fim } = janelaTurno(dia, turno);
  const proximoFim = new Date(new Date(fim).getTime() + 12 * 3_600_000).toISOString();
  const agora = new Date().toISOString();
  const sb = await supabaseServidor();

  const diasDoTurno = [...new Set([diaLocal(new Date(inicio)), diaLocal(new Date(new Date(fim).getTime() - 60_000))])];
  const [tarefas, inter, sinais, aprovadas, suspensas, sn, visitas, consultas, notas, leituras, ...dosesPorDia] = await Promise.all([
    sb
      .from("tarefas")
      .select("id, titulo, prazo, status, residente:residentes(nome), area:areas(nome)")
      .gte("prazo", inicio)
      .lt("prazo", fim)
      .in("status", ["pendente", "nao_realizada", "devolvida"])
      .order("prazo"),
    sb
      .from("registros_prontuario")
      .select("id, residente_id, categoria, texto, ocorrido_em, residente:residentes(nome), autor:perfis!registros_prontuario_registrado_por_fkey(nome)")
      .eq("tipo", "intercorrencia")
      .gte("ocorrido_em", inicio)
      .lt("ocorrido_em", fim)
      .order("ocorrido_em"),
    sb
      .from("sinais_vitais")
      .select("id, residente_id, medido_em, fora_faixa, pa_sistolica, pa_diastolica, fc, spo2, temperatura, glicemia, residente:residentes(nome)")
      .gte("medido_em", inicio)
      .lt("medido_em", fim)
      .neq("fora_faixa", "{}")
      .order("medido_em"),
    sb.from("prescricoes").select("id, medicamento, dose, residente:residentes(nome)").gte("aprovado_em", inicio).lt("aprovado_em", fim),
    sb
      .from("prescricoes")
      .select("id, medicamento, motivo_encerramento, residente:residentes(nome)")
      .eq("status", "suspensa")
      .gte("encerrado_em", inicio)
      .lt("encerrado_em", fim),
    sb
      .from("administracoes")
      .select("id, motivo, administrado_em, prescricao:prescricoes(medicamento), residente:residentes(nome)")
      .is("previsto_em", null)
      .gte("administrado_em", inicio)
      .lt("administrado_em", fim),
    sb.from("visitas").select("id, inicio, visitante_nome, residente:residentes(nome)").eq("status", "agendada").gte("inicio", fim).lt("inicio", proximoFim).order("inicio"),
    sb.from("consultas").select("id, data_hora, descricao, local_tipo, residente:residentes(nome)").neq("status", "cancelada").gte("data_hora", fim).lt("data_hora", proximoFim).order("data_hora"),
    sb.from("passagem_notas").select("id, texto, criado_em, autor:perfis(nome)").eq("dia", dia).eq("turno", turno).order("criado_em"),
    sb.from("passagem_leituras").select("perfil_id, lido_em, perfil:perfis(nome)").eq("dia", dia).eq("turno", turno).order("lido_em"),
    ...(med.ver ? diasDoTurno.map((d) => sb.rpc("doses_do_dia", { p_dia: d })) : []),
  ]);

  type Nome = { nome: string } | null;
  const lista = <T,>(r: { data: unknown }) => ((r.data ?? []) as T[]);
  const dosesProblema = dosesPorDia
    .flatMap((r) => lista<Dose>(r))
    .filter((d) => d.previsto_em >= inicio && d.previsto_em < fim && d.previsto_em < agora && d.resultado !== "dado")
    .sort((a, b) => a.previsto_em.localeCompare(b.previsto_em));
  const jaLi = lista<{ perfil_id: string }>(leituras).some((l) => l.perfil_id === perfil.id);
  const anterior = turnoVizinho(dia, turno, -1);
  const seguinte = turnoVizinho(dia, turno, 1);
  const fimJaPassou = fim <= agora;
  const terminaEm = new Date(fim).getTime() - Date.now();

  return (
    <Moldura perfil={perfil} atual="/passagem">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <header className="space-y-2">
          <h1 className="text-2xl font-bold">Passagem de plantão</h1>
          <div className="flex items-center gap-2">
            <Link href={`/passagem?dia=${anterior.dia}&turno=${anterior.turno}`} className="botao-secundario !min-h-11 !px-3" aria-label="Turno anterior">
              ‹
            </Link>
            <p className="flex-1 text-center font-semibold">{nomeTurno(dia, turno)}</p>
            <Link href={`/passagem?dia=${seguinte.dia}&turno=${seguinte.turno}`} className="botao-secundario !min-h-11 !px-3" aria-label="Próximo turno">
              ›
            </Link>
          </div>
          {!fimJaPassou && (
            <p className="text-center text-sm text-slate-500">
              Turno em andamento{terminaEm < 3 * 3_600_000 ? `: termina às ${horaLocal(fim)}` : ""}. O resumo se completa até o fim.
            </p>
          )}
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <Bloco titulo="Intercorrências" vazio="Nenhuma intercorrência registrada." qtd={lista(inter).length}>
          {lista<{ id: string; residente_id: string; categoria: string | null; texto: string; ocorrido_em: string; residente: Nome; autor: Nome }>(inter).map((g) => (
            <li key={g.id}>
              <span className="font-semibold">
                {horaLocal(g.ocorrido_em)} · {g.residente?.nome}
                {g.categoria && ` (${g.categoria})`}:
              </span>{" "}
              {g.texto} <span className="text-slate-500">· {g.autor?.nome}</span>
            </li>
          ))}
        </Bloco>

        <Bloco titulo="Sinais fora da faixa" vazio="Nenhum sinal fora da faixa." qtd={lista(sinais).length}>
          {lista<{ id: string; medido_em: string; fora_faixa: string[]; residente: Nome } & Record<string, unknown>>(sinais).map((s) => (
            <li key={s.id}>
              <span className="font-semibold">
                {horaLocal(s.medido_em)} · {s.residente?.nome}:
              </span>{" "}
              <span className="text-rose-700">
                {s.fora_faixa
                  .map((t) => `${SINAIS.find((x) => x.tipo === t)?.curto} ${String(s[t] ?? "").replace(".", ",")}`)
                  .join(" · ")}
              </span>
            </li>
          ))}
        </Bloco>

        {med.ver && (
          <Bloco titulo="Medicação: recusada, não dada ou sem registro" vazio="Todas as doses do turno foram dadas." qtd={dosesProblema.length}>
            {dosesProblema.map((d) => (
              <li key={`${d.prescricao_id}${d.previsto_em}`}>
                <span className="font-semibold">
                  {horaLocal(d.previsto_em)} · {d.residente_nome}:
                </span>{" "}
                {d.medicamento} ({d.dose}) ·{" "}
                <span className={d.resultado ? "text-amber-800" : "font-semibold text-rose-700"}>
                  {d.resultado ? NOMES_RESULTADO[d.resultado] : "sem registro"}
                </span>
                {d.motivo && ` · ${d.motivo}`}
              </li>
            ))}
          </Bloco>
        )}

        {med.ver && (lista(sn).length > 0 || lista(aprovadas).length > 0 || lista(suspensas).length > 0) && (
          <section className="cartao space-y-1.5 text-sm">
            <h2 className="font-bold">Mudanças na medicação</h2>
            {lista<{ id: string; medicamento: string; dose: string; residente: Nome }>(aprovadas).map((p) => (
              <p key={p.id}>
                <span className="font-semibold text-emerald-700">Começou:</span> {p.residente?.nome} · {p.medicamento} ({p.dose})
              </p>
            ))}
            {lista<{ id: string; medicamento: string; motivo_encerramento: string | null; residente: Nome }>(suspensas).map((p) => (
              <p key={p.id}>
                <span className="font-semibold text-slate-700">Suspenso:</span> {p.residente?.nome} · {p.medicamento}
                {p.motivo_encerramento && ` (${p.motivo_encerramento})`}
              </p>
            ))}
            {lista<{ id: string; motivo: string | null; administrado_em: string; prescricao: { medicamento: string } | null; residente: Nome }>(sn).map((a) => (
              <p key={a.id}>
                <span className="font-semibold">Se necessário {horaLocal(a.administrado_em)}:</span> {a.residente?.nome} · {a.prescricao?.medicamento}
                {a.motivo && ` (${a.motivo})`}
              </p>
            ))}
          </section>
        )}

        <Bloco titulo="Tarefas não concluídas" vazio="Todas as tarefas do turno foram registradas." qtd={lista(tarefas).length}>
          {lista<{ id: string; titulo: string; prazo: string; status: StatusTarefa; residente: Nome; area: Nome }>(tarefas).map((t) => (
            <li key={t.id}>
              <span className="font-semibold">
                {horaLocal(t.prazo)} · {t.titulo}
              </span>
              {t.residente && ` · ${t.residente.nome}`}
              {t.area && <span className="text-slate-500"> · {t.area.nome}</span>} · <span className="text-amber-800">{NOMES_STATUS[t.status]}</span>
            </li>
          ))}
        </Bloco>

        <Bloco titulo="No próximo turno" vazio="Nenhuma visita ou consulta marcada." qtd={lista(visitas).length + lista(consultas).length}>
          {lista<{ id: string; inicio: string; visitante_nome: string; residente: Nome }>(visitas).map((v) => (
            <li key={v.id}>
              <span className="font-semibold">{dataHoraLocal(v.inicio)} · Visita</span> para {v.residente?.nome} ({v.visitante_nome})
            </li>
          ))}
          {lista<{ id: string; data_hora: string; descricao: string; local_tipo: string; residente: Nome }>(consultas).map((c) => (
            <li key={c.id}>
              <span className="font-semibold">{dataHoraLocal(c.data_hora)} · Consulta</span> {c.residente?.nome}: {c.descricao} (
              {c.local_tipo === "externa" ? "fora da ILPI" : "na ILPI"})
            </li>
          ))}
        </Bloco>

        <section className="cartao space-y-3">
          <h2 className="font-bold">Observações de quem passou o plantão</h2>
          {lista(notas).length === 0 && <p className="text-sm text-slate-500">Nenhuma observação ainda.</p>}
          {lista<{ id: string; texto: string; criado_em: string; autor: Nome }>(notas).map((n) => (
            <p key={n.id} className="whitespace-pre-line text-sm">
              <span className="text-slate-500">
                {dataHoraLocal(n.criado_em)} · {n.autor?.nome}:
              </span>{" "}
              {n.texto}
            </p>
          ))}
          <form action={adicionarNota} className="space-y-2">
            <input type="hidden" name="dia" value={dia} />
            <input type="hidden" name="turno" value={turno} />
            <textarea name="texto" className="campo" rows={3} placeholder="O que quem chega precisa saber? Ex.: Dona Maria comeu pouco no jantar, observar." required />
            <button className="botao-secundario w-full">Adicionar observação</button>
          </form>
        </section>

        <section className="cartao space-y-3">
          <h2 className="font-bold">Quem assumiu</h2>
          {lista(leituras).length === 0 ? (
            <p className="text-sm text-slate-500">Ninguém confirmou a leitura ainda.</p>
          ) : (
            <ul className="text-sm">
              {lista<{ perfil_id: string; lido_em: string; perfil: Nome }>(leituras).map((l) => (
                <li key={l.perfil_id}>
                  {l.perfil?.nome} · leu às {horaLocal(l.lido_em)} de {dataHoraLocal(l.lido_em).slice(0, 5)}
                </li>
              ))}
            </ul>
          )}
          {jaLi ? (
            <p className="rounded-lg bg-emerald-50 p-3 text-sm font-semibold text-emerald-900">Você já confirmou esta passagem.</p>
          ) : (
            <form action={confirmarLeitura}>
              <input type="hidden" name="dia" value={dia} />
              <input type="hidden" name="turno" value={turno} />
              <button className="botao w-full">Li e assumi o plantão</button>
            </form>
          )}
        </section>
      </main>
    </Moldura>
  );
}
