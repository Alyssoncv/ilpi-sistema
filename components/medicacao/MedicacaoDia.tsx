"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { get, set } from "idb-keyval";
import { supabaseNavegador } from "@/lib/supabase/client";
import { enviarDoseSupabase } from "@/lib/offline/enviador";
import { adicionarDose, aoMudarDoses, enviarDoses, listarDoses, removerDose, type DosePendente } from "@/lib/offline/filaDoses";
import {
  agruparPorHorario,
  chaveDose,
  NOMES_RESULTADO,
  situacaoDose,
  turnoDoHorario,
  validarDose,
  type Dose,
  type ResultadoDose,
  type SituacaoDose,
} from "@/lib/medicacao";
import { diaLocal, horaLocal, limitesDoDia } from "@/lib/tarefas";

interface SeNecessario {
  id: string;
  medicamento: string;
  apresentacao: string | null;
  dose: string;
  via: string;
  indicacao: string | null;
  residente: { nome: string; quarto: string | null } | null;
}

interface DoseAvulsa {
  id: string;
  resultado: ResultadoDose;
  motivo: string | null;
  administrado_em: string;
  prescricao: { medicamento: string; dose: string } | null;
  residente: { nome: string } | null;
  registrado: { nome: string } | null;
}

interface Cache {
  doses: Dose[];
  sn: SeNecessario[];
  avulsas: DoseAvulsa[];
  quando: string;
}

const CORES: Record<SituacaoDose, string> = {
  atrasada: "border-l-rose-600",
  agora: "border-l-teal-600",
  proxima: "border-l-slate-300",
  feita: "border-l-emerald-500",
};

const DESFAZER_SEG = 5;

export default function MedicacaoDia({
  perfilId,
  podeDar,
  podeConferir,
}: {
  perfilId: string;
  podeDar: boolean;
  podeConferir: boolean;
}) {
  const chaveCache = `medicacao-${perfilId}`;
  const [dados, setDados] = useState<Cache | null>(null);
  const [fila, setFila] = useState<DosePendente[]>([]);
  const [online, setOnline] = useState(true);
  const [agora, setAgora] = useState(() => new Date());
  const [residente, setResidente] = useState("");
  const [motivoAberto, setMotivoAberto] = useState<{ chave: string; resultado: ResultadoDose } | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  // Doses marcadas como "Dado" há menos de 5 s: ainda dá para desfazer.
  const [emEspera, setEmEspera] = useState<Record<string, number>>({});
  const temporizadores = useRef<Record<string, { t: ReturnType<typeof setTimeout>; gravar: () => Promise<void> }>>({});

  // Saiu da tela antes dos 5 s: grava na hora o que estava marcado (nada se perde).
  useEffect(() => {
    const pendentes = temporizadores.current;
    const gravarTudo = () => {
      for (const [chave, p] of Object.entries(pendentes)) {
        clearTimeout(p.t);
        delete pendentes[chave];
        p.gravar();
      }
    };
    window.addEventListener("pagehide", gravarTudo);
    return () => {
      window.removeEventListener("pagehide", gravarTudo);
      gravarTudo();
    };
  }, []);

  const lerFila = useCallback(async () => {
    setFila((await listarDoses()).filter((d) => d.perfil_id === perfilId));
  }, [perfilId]);

  const carregar = useCallback(async () => {
    const sb = supabaseNavegador();
    const hoje = diaLocal(new Date());
    const ontem = diaLocal(new Date(Date.now() - 86_400_000));
    const [r1, r2, r3, r4] = await Promise.all([
      sb.rpc("doses_do_dia", { p_dia: ontem }),
      sb.rpc("doses_do_dia", { p_dia: hoje }),
      sb
        .from("prescricoes")
        .select("id, medicamento, apresentacao, dose, via, indicacao, residente:residentes(nome, quarto)")
        .eq("status", "ativa")
        .eq("se_necessario", true),
      sb
        .from("administracoes")
        .select("id, resultado, motivo, administrado_em, prescricao:prescricoes(medicamento, dose), residente:residentes(nome), registrado:perfis(nome)")
        .is("previsto_em", null)
        .gte("administrado_em", limitesDoDia(hoje).inicio)
        .order("administrado_em", { ascending: false }),
    ]);
    if (r1.error || r2.error || r3.error || r4.error) return;
    const limite = Date.now() - 12 * 3_600_000;
    const doses = [
      // De ontem, só o que ficou sem registro nas últimas 12 horas (plantão da noite).
      ...((r1.data ?? []) as Dose[]).filter((d) => !d.resultado && new Date(d.previsto_em).getTime() >= limite),
      ...((r2.data ?? []) as Dose[]),
    ];
    const novo: Cache = {
      doses: [...new Map(doses.map((d) => [chaveDose(d), d])).values()],
      sn: (r3.data ?? []) as unknown as SeNecessario[],
      avulsas: (r4.data ?? []) as unknown as DoseAvulsa[],
      quando: new Date().toISOString(),
    };
    setDados(novo);
    await set(chaveCache, novo);
  }, [chaveCache]);

  const sincronizar = useCallback(async () => {
    if (!navigator.onLine) return;
    await enviarDoses(enviarDoseSupabase, perfilId).catch(() => 0);
    await lerFila();
    await carregar();
  }, [carregar, lerFila, perfilId]);

  useEffect(() => {
    (async () => {
      const c = await get<Cache>(chaveCache);
      if (c) setDados(c);
      await lerFila();
      await sincronizar();
    })();
    const atualizarOnline = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) sincronizar();
    };
    atualizarOnline();
    window.addEventListener("online", atualizarOnline);
    window.addEventListener("offline", atualizarOnline);
    const tira = aoMudarDoses(lerFila);
    const relogio = setInterval(() => setAgora(new Date()), 30_000);
    const tentativa = setInterval(sincronizar, 2 * 60_000);
    return () => {
      window.removeEventListener("online", atualizarOnline);
      window.removeEventListener("offline", atualizarOnline);
      tira();
      clearInterval(relogio);
      clearInterval(tentativa);
    };
  }, [chaveCache, lerFila, sincronizar]);

  const naFila = useMemo(() => {
    const m = new Map<string, DosePendente>();
    for (const d of fila) if (d.previsto_em) m.set(`${d.prescricao_id}|${new Date(d.previsto_em).toISOString()}`, d);
    return m;
  }, [fila]);

  // Doses com o que está guardado no celular aplicado por cima.
  const doses = useMemo(
    () =>
      (dados?.doses ?? []).map((d) => {
        const p = naFila.get(chaveDose(d));
        return p && !d.resultado
          ? { ...d, resultado: p.resultado, motivo: p.motivo || null, administrado_em: p.administrado_em, registrado_por_nome: "você (aguardando envio)" }
          : d;
      }),
    [dados, naFila],
  );

  const residentes = useMemo(
    () => [...new Map(doses.map((d) => [d.residente_id, d.residente_nome])).entries()].sort((a, b) => a[1].localeCompare(b[1])),
    [doses],
  );
  const filtradas = residente ? doses.filter((d) => d.residente_id === residente) : doses;
  const grupos = agruparPorHorario(filtradas);
  const atrasadas = filtradas.filter((d) => situacaoDose(d, agora) === "atrasada" && !emEspera[chaveDose(d)]).length;
  const comErro = fila.filter((d) => d.erro_definitivo);
  const aguardando = fila.length - comErro.length;

  async function gravar(d: Dose, resultado: ResultadoDose, texto: string) {
    await adicionarDose({
      client_id: crypto.randomUUID(),
      perfil_id: perfilId,
      prescricao_id: d.prescricao_id,
      previsto_em: d.previsto_em,
      resultado,
      motivo: texto.trim(),
      observacao: "",
      administrado_em: new Date().toISOString(),
      descricao: `${d.medicamento} · ${d.residente_nome} · ${horaLocal(d.previsto_em)}`,
    });
    await lerFila();
    sincronizar();
  }

  function marcarDado(d: Dose) {
    const chave = chaveDose(d);
    setEmEspera((e) => ({ ...e, [chave]: Date.now() }));
    const executar = () => gravar(d, "dado", "");
    temporizadores.current[chave] = {
      gravar: executar,
      t: setTimeout(async () => {
        delete temporizadores.current[chave];
        await executar();
        setEmEspera(({ [chave]: _, ...resto }) => resto);
      }, DESFAZER_SEG * 1000),
    };
  }

  function desfazer(chave: string) {
    clearTimeout(temporizadores.current[chave]?.t);
    delete temporizadores.current[chave];
    setEmEspera(({ [chave]: _, ...resto }) => resto);
  }

  async function confirmarMotivo(d: Dose) {
    if (!motivoAberto) return;
    const msg = validarDose(motivoAberto.resultado, motivo, false);
    if (msg) return setErro(msg);
    setErro(null);
    await gravar(d, motivoAberto.resultado, motivo);
    setMotivoAberto(null);
    setMotivo("");
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 p-4 pb-16">
      <header>
        <h1 className="text-2xl font-bold">Medicação</h1>
        <p className="text-sm text-slate-600">
          {doses.filter((d) => d.resultado).length} de {doses.length} doses registradas
          {atrasadas > 0 && <span className="font-semibold text-rose-700"> · {atrasadas === 1 ? "1 atrasada" : `${atrasadas} atrasadas`}</span>}
        </p>
      </header>

      <div
        className={`rounded-xl p-3 text-sm ${
          !online ? "bg-amber-50 text-amber-900" : aguardando ? "bg-sky-50 text-sky-900" : "bg-emerald-50 text-emerald-900"
        }`}
      >
        {!online && <p className="font-semibold">Sem internet. Pode continuar registrando: fica guardado no celular.</p>}
        {aguardando > 0 && (
          <p>
            {aguardando === 1 ? "1 dose aguardando envio." : `${aguardando} doses aguardando envio.`}{" "}
            {online && (
              <button className="font-semibold underline" onClick={sincronizar}>
                Enviar agora
              </button>
            )}
          </p>
        )}
        {online && aguardando === 0 && <p>Tudo enviado.</p>}
        {dados && <p className="mt-1 text-xs opacity-75">Lista atualizada às {horaLocal(dados.quando)}</p>}
      </div>

      {comErro.length > 0 && (
        <section className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
          <p className="font-semibold">Doses que não puderam ser enviadas. Avise a enfermeira.</p>
          {comErro.map((d) => (
            <div key={d.client_id} className="flex items-center justify-between gap-2">
              <span>
                {d.descricao}: {d.erro_definitivo}
              </span>
              <button className="shrink-0 underline" onClick={() => removerDose(d.client_id)}>
                Remover
              </button>
            </div>
          ))}
        </section>
      )}

      {residentes.length > 1 && (
        <label className="block">
          <span className="rotulo">Residente</span>
          <select className="campo" value={residente} onChange={(e) => setResidente(e.target.value)}>
            <option value="">Todos</option>
            {residentes.map(([id, nome]) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
          </select>
        </label>
      )}

      {!dados && <p className="cartao text-center text-slate-600">Conecte-se à internet para baixar a medicação.</p>}
      {dados && doses.length === 0 && (
        <p className="cartao text-center text-slate-600">Nenhuma dose prevista. As receitas aparecem aqui depois de aprovadas pela enfermeira.</p>
      )}

      {grupos.map((g) => {
        const feitas = g.doses.filter((d) => d.resultado).length;
        const tudoFeito = feitas === g.doses.length;
        return (
          <details key={g.quando} open={!tudoFeito} className="space-y-2">
            <summary className="cursor-pointer list-none text-sm font-bold uppercase tracking-wide text-slate-500">
              {g.horario}
              {diaLocal(new Date(g.quando)) === diaLocal(new Date(agora.getTime() - 86_400_000)) && " (ontem)"} · {feitas} de {g.doses.length}
              {tudoFeito && " ✓"}
            </summary>
            <div className="mt-2 space-y-2">
              {g.doses.map((d) => {
                const chave = chaveDose(d);
                const espera = emEspera[chave];
                const s = espera ? "feita" : situacaoDose(d, agora);
                return (
                  <article key={chave} className={`cartao border-l-4 ${CORES[s]} ${d.resultado ? "opacity-75" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold">
                          {d.residente_nome}
                          {d.quarto && <span className="font-normal text-slate-500"> · Quarto {d.quarto}</span>}
                        </p>
                        <p className="text-base">
                          {d.medicamento}
                          {d.apresentacao && <span className="text-slate-600"> {d.apresentacao}</span>}
                        </p>
                        <p className="text-sm text-slate-600">
                          {d.dose} · {d.via}
                        </p>
                        {d.instrucoes && <p className="mt-1 text-sm text-slate-600">{d.instrucoes}</p>}
                        {d.controle !== "nenhum" && (
                          <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                            Controlado ({d.controle})
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 text-lg font-bold tabular-nums">{horaLocal(d.previsto_em)}</span>
                    </div>

                    {d.resultado && (
                      <p className="mt-2 text-sm">
                        <span className="font-semibold">{NOMES_RESULTADO[d.resultado]}</span>
                        {d.administrado_em && ` às ${horaLocal(d.administrado_em)}`}
                        {d.registrado_por_nome && ` por ${d.registrado_por_nome}`}
                        {d.motivo && ` · ${d.motivo}`}
                      </p>
                    )}

                    {!d.resultado && espera && (
                      <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-emerald-50 p-2 text-sm text-emerald-900">
                        <span>Marcado como dado.</span>
                        <button className="min-h-10 rounded-lg px-3 font-semibold underline" onClick={() => desfazer(chave)}>
                          Desfazer
                        </button>
                      </div>
                    )}

                    {!d.resultado && !espera && podeDar && motivoAberto?.chave !== chave && (
                      <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button className="botao flex-1" onClick={() => marcarDado(d)}>
                          Dado
                        </button>
                        <button
                          className="min-h-12 rounded-lg px-3 text-sm font-medium text-slate-700 underline-offset-2 hover:underline"
                          onClick={() => {
                            setMotivoAberto({ chave, resultado: "recusado" });
                            setMotivo("");
                            setErro(null);
                          }}
                        >
                          Recusou
                        </button>
                        <button
                          className="min-h-12 rounded-lg px-3 text-sm font-medium text-slate-700 underline-offset-2 hover:underline"
                          onClick={() => {
                            setMotivoAberto({ chave, resultado: "nao_dado" });
                            setMotivo("");
                            setErro(null);
                          }}
                        >
                          Não dado
                        </button>
                      </div>
                    )}

                    {motivoAberto?.chave === chave && (
                      <div className="mt-3 space-y-2">
                        <label className="block">
                          <span className="rotulo">
                            {motivoAberto.resultado === "recusado" ? "Motivo da recusa" : "Por que não foi dado?"}
                          </span>
                          <input
                            className="campo"
                            value={motivo}
                            onChange={(e) => setMotivo(e.target.value)}
                            placeholder={motivoAberto.resultado === "recusado" ? "Ex.: cuspiu, não quis abrir a boca" : "Ex.: em jejum para exame, falta do remédio"}
                            autoFocus
                          />
                        </label>
                        {erro && <p className="text-sm text-rose-700">{erro}</p>}
                        <div className="flex gap-2">
                          <button className="botao flex-1" onClick={() => confirmarMotivo(d)}>
                            Registrar {NOMES_RESULTADO[motivoAberto.resultado].toLowerCase()}
                          </button>
                          <button className="botao-secundario" onClick={() => setMotivoAberto(null)}>
                            Voltar
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          </details>
        );
      })}

      {podeDar && dados && <SeNecessarioForm sn={dados.sn} perfilId={perfilId} aoRegistrar={sincronizar} />}

      {dados && dados.avulsas.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">Se necessário, hoje</h2>
          {dados.avulsas.map((a) => (
            <p key={a.id} className="cartao text-sm">
              <span className="font-semibold">{horaLocal(a.administrado_em)}</span> · {a.residente?.nome} ·{" "}
              {a.prescricao?.medicamento} ({a.prescricao?.dose}) · {NOMES_RESULTADO[a.resultado]}
              {a.motivo && ` · ${a.motivo}`}
              {a.registrado && <span className="text-slate-500"> · {a.registrado.nome}</span>}
            </p>
          ))}
        </section>
      )}

      {podeConferir && <ConferenciaPapel />}
    </main>
  );
}

function SeNecessarioForm({ sn, perfilId, aoRegistrar }: { sn: SeNecessario[]; perfilId: string; aoRegistrar: () => void }) {
  const [aberto, setAberto] = useState(false);
  const [id, setId] = useState("");
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  if (sn.length === 0) return null;
  const escolhida = sn.find((s) => s.id === id);

  async function registrar() {
    if (!escolhida) return setErro("Escolha o remédio.");
    const msg = validarDose("dado", motivo, true);
    if (msg) return setErro(msg);
    await adicionarDose({
      client_id: crypto.randomUUID(),
      perfil_id: perfilId,
      prescricao_id: escolhida.id,
      previsto_em: null,
      resultado: "dado",
      motivo: motivo.trim(),
      observacao: "",
      administrado_em: new Date().toISOString(),
      descricao: `${escolhida.medicamento} (se necessário) · ${escolhida.residente?.nome}`,
    });
    setAberto(false);
    setId("");
    setMotivo("");
    setErro(null);
    aoRegistrar();
  }

  if (!aberto) {
    return (
      <button className="botao-secundario w-full" onClick={() => setAberto(true)}>
        Registrar remédio &quot;se necessário&quot;
      </button>
    );
  }
  return (
    <section className="cartao space-y-3">
      <h2 className="font-bold">Remédio &quot;se necessário&quot;</h2>
      <label className="block">
        <span className="rotulo">Residente e remédio</span>
        <select className="campo" value={id} onChange={(e) => setId(e.target.value)}>
          <option value="">Escolha...</option>
          {[...sn]
            .sort((a, b) => (a.residente?.nome ?? "").localeCompare(b.residente?.nome ?? ""))
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.residente?.nome}: {s.medicamento} {s.apresentacao ?? ""} ({s.dose})
              </option>
            ))}
        </select>
      </label>
      {escolhida?.indicacao && <p className="text-sm text-slate-600">Quando dar: {escolhida.indicacao}</p>}
      <label className="block">
        <span className="rotulo">Motivo</span>
        <input className="campo" value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: dor de cabeça, febre 38,2" />
      </label>
      {erro && <p className="text-sm text-rose-700">{erro}</p>}
      <div className="flex gap-2">
        <button className="botao flex-1" onClick={registrar}>
          Registrar dado
        </button>
        <button className="botao-secundario" onClick={() => setAberto(false)}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

/** Período em paralelo: no fim do turno, a enfermeira ou o supervisor compara com a folha de papel. */
function ConferenciaPapel() {
  const [lista, setLista] = useState<{ id: string; dia: string; turno: string; confere: boolean; divergencias: string | null; criado_em: string; perfil: { nome: string } | null }[]>([]);
  const [confere, setConfere] = useState<"sim" | "nao">("sim");
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);

  const ler = useCallback(async () => {
    const { data } = await supabaseNavegador()
      .from("conferencias_papel")
      .select("id, dia, turno, confere, divergencias, criado_em, perfil:perfis(nome)")
      .order("criado_em", { ascending: false })
      .limit(6);
    setLista((data ?? []) as unknown as typeof lista);
  }, []);
  useEffect(() => {
    ler();
  }, [ler]);

  // O turno que acabou: às 07h fecha o noturno (do dia anterior), às 19h fecha o diurno.
  const agora = new Date();
  const turno = turnoDoHorario(agora.toISOString()) === "diurno" ? "noturno" : "diurno";
  const dia = turno === "noturno" ? diaLocal(new Date(agora.getTime() - 12 * 3_600_000)) : diaLocal(agora);

  async function salvar() {
    setErro(null);
    if (confere === "nao" && !texto.trim()) return setErro("Descreva o que não bateu.");
    const { error } = await supabaseNavegador()
      .from("conferencias_papel")
      .insert({ dia, turno, confere: confere === "sim", divergencias: texto.trim() || null });
    if (error) return setErro(error.message);
    setTexto("");
    setOk("Conferência registrada.");
    ler();
  }

  return (
    <section className="cartao space-y-3">
      <h2 className="font-bold">Conferência com a folha de papel</h2>
      <p className="text-sm text-slate-600">
        Durante os 30 dias em paralelo: compare o sistema com a folha do turno{" "}
        <strong>
          {turno === "diurno" ? "diurno" : "noturno"} de {dia.split("-").reverse().join("/")}
        </strong>
        .
      </p>
      <div className="flex gap-4">
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" checked={confere === "sim"} onChange={() => setConfere("sim")} className="h-5 w-5" />
          Bateu tudo
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input type="radio" checked={confere === "nao"} onChange={() => setConfere("nao")} className="h-5 w-5" />
          Teve diferença
        </label>
      </div>
      {confere === "nao" && (
        <textarea className="campo" rows={3} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="O que não bateu?" />
      )}
      {erro && <p className="text-sm text-rose-700">{erro}</p>}
      {ok && <p className="text-sm text-emerald-700">{ok}</p>}
      <button className="botao w-full" onClick={salvar}>
        Registrar conferência
      </button>
      {lista.length > 0 && (
        <ul className="space-y-1 text-sm text-slate-600">
          {lista.map((c) => (
            <li key={c.id}>
              {c.dia.split("-").reverse().join("/")} {c.turno}: {c.confere ? "bateu" : `diferença: ${c.divergencias}`}
              {c.perfil && ` · ${c.perfil.nome}`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
