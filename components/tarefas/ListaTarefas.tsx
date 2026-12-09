"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { get, set } from "idb-keyval";
import { supabaseNavegador } from "@/lib/supabase/client";
import { aoMudar, listar, processar, remover, type RegistroPendente } from "@/lib/offline/fila";
import { enviadorSupabase } from "@/lib/offline/enviador";
import {
  agruparPorSituacao,
  diaLocal,
  horaLocal,
  limitesDoDia,
  situacao,
  TITULOS_SITUACAO,
  type Situacao,
} from "@/lib/tarefas";
import { NOMES_FOTO, NOMES_STATUS, type Perfil, type Tarefa } from "@/lib/tipos";
import RegistrarTarefa from "./RegistrarTarefa";

const CAMPOS =
  "id, titulo, instrucoes, area_id, turno, residente_id, responsavel_id, local, prazo, tolerancia_min, exige_foto, status, residente:residentes(nome, quarto), area:areas(nome)";

type TarefaLista = Tarefa & { responsavel_id: string | null; motivo_devolucao?: string | null };

const CORES: Record<Situacao, string> = {
  devolvida: "border-l-amber-500",
  atrasada: "border-l-rose-600",
  agora: "border-l-teal-600",
  mais_tarde: "border-l-slate-300",
  concluida: "border-l-emerald-500 opacity-70",
};

export default function ListaTarefas({ perfil }: { perfil: Perfil }) {
  const chaveCache = `tarefas-${perfil.id}`;
  const [tarefas, setTarefas] = useState<TarefaLista[]>([]);
  const [atualizadoEm, setAtualizadoEm] = useState<string | null>(null);
  const [fila, setFila] = useState<RegistroPendente[]>([]);
  const [online, setOnline] = useState(true);
  const [carregando, setCarregando] = useState(true);
  const [aberta, setAberta] = useState<string | null>(null);
  const [agora, setAgora] = useState(() => new Date());

  const lerFila = useCallback(async () => {
    setFila((await listar()).filter((r) => r.perfil_id === perfil.id));
  }, [perfil.id]);

  const carregar = useCallback(async () => {
    const hoje = diaLocal(new Date());
    const ontem = diaLocal(new Date(Date.now() - 24 * 60 * 60_000));
    const { inicio } = limitesDoDia(ontem);
    const { fim } = limitesDoDia(hoje);
    const { data, error } = await supabaseNavegador()
      .from("tarefas")
      .select(CAMPOS)
      .gte("prazo", inicio)
      .lt("prazo", fim)
      .order("prazo");
    if (error || !data) return false;
    const inicioHoje = limitesDoDia(hoje).inicio;
    const minhas = (data as unknown as TarefaLista[]).filter((t) => {
      // De ontem, só o que ficou pendente ou foi devolvido.
      if (t.prazo < inicioHoje && !["pendente", "devolvida"].includes(t.status)) return false;
      if (perfil.papel === "colaborador") return true; // o banco já filtra pela área e turno
      return t.responsavel_id === perfil.id || (perfil.area_id !== null && t.area_id === perfil.area_id);
    });
    const devolvidas = minhas.filter((t) => t.status === "devolvida").map((t) => t.id);
    if (devolvidas.length) {
      const { data: confs } = await supabaseNavegador()
        .from("conferencias")
        .select("tarefa_id, comentario, criado_em")
        .in("tarefa_id", devolvidas)
        .eq("decisao", "devolvida")
        .order("criado_em", { ascending: false });
      for (const t of minhas) {
        t.motivo_devolucao = (confs as { tarefa_id: string; comentario: string | null }[] | null)?.find((c) => c.tarefa_id === t.id)?.comentario ?? null;
      }
    }
    const quando = new Date().toISOString();
    setTarefas(minhas);
    setAtualizadoEm(quando);
    await set(chaveCache, { tarefas: minhas, quando });
    return true;
  }, [chaveCache, perfil]);

  const sincronizar = useCallback(async () => {
    if (!navigator.onLine) return;
    await processar(enviadorSupabase, perfil.id).catch(() => null);
    await lerFila();
    await carregar();
  }, [carregar, lerFila, perfil.id]);

  useEffect(() => {
    (async () => {
      const cache = await get<{ tarefas: TarefaLista[]; quando: string }>(chaveCache);
      if (cache) {
        setTarefas(cache.tarefas);
        setAtualizadoEm(cache.quando);
      }
      await lerFila();
      setCarregando(false);
      await sincronizar();
    })();
    const params = new URLSearchParams(window.location.search);
    setAberta(params.get("t"));

    const atualizarOnline = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) sincronizar();
    };
    atualizarOnline();
    window.addEventListener("online", atualizarOnline);
    window.addEventListener("offline", atualizarOnline);
    const voltar = () => setAberta(new URLSearchParams(window.location.search).get("t"));
    window.addEventListener("popstate", voltar);
    const tira = aoMudar(lerFila);
    const relogio = setInterval(() => setAgora(new Date()), 60_000);
    const tentativa = setInterval(sincronizar, 2 * 60_000);
    return () => {
      window.removeEventListener("online", atualizarOnline);
      window.removeEventListener("offline", atualizarOnline);
      window.removeEventListener("popstate", voltar);
      tira();
      clearInterval(relogio);
      clearInterval(tentativa);
    };
  }, [chaveCache, lerFila, sincronizar]);

  const naFila = useMemo(() => new Set(fila.map((r) => r.tarefa_id)), [fila]);
  // Tarefa registrada no celular aparece como feita, mesmo antes de chegar ao servidor.
  const visiveis = useMemo(
    () => tarefas.map((t) => (naFila.has(t.id) ? { ...t, status: "realizada" as const } : t)),
    [tarefas, naFila],
  );
  const grupos = useMemo(() => agruparPorSituacao(visiveis, agora), [visiveis, agora]);
  const comErro = fila.filter((r) => r.erro_definitivo);
  const aguardando = fila.length - comErro.length;

  function abrir(id: string | null) {
    const url = id ? `?t=${id}` : window.location.pathname;
    window.history.pushState(null, "", url);
    setAberta(id);
  }

  const tarefaAberta = aberta ? visiveis.find((t) => t.id === aberta) : undefined;
  if (tarefaAberta) {
    return (
      <RegistrarTarefa
        tarefa={tarefaAberta}
        perfilId={perfil.id}
        jaRegistrada={naFila.has(tarefaAberta.id) || !["pendente", "devolvida"].includes(tarefaAberta.status)}
        aoVoltar={() => window.history.back()}
        aoRegistrar={async () => {
          await lerFila();
          window.history.back();
          sincronizar();
        }}
      />
    );
  }

  return (
    <main className="mx-auto max-w-2xl space-y-5 p-4 pb-16">
      <div
        className={`rounded-xl p-3 text-sm ${
          !online ? "bg-amber-50 text-amber-900" : aguardando ? "bg-sky-50 text-sky-900" : "bg-emerald-50 text-emerald-900"
        }`}
      >
        {!online && <p className="font-semibold">Sem internet. Pode continuar registrando: tudo fica guardado no celular.</p>}
        {aguardando > 0 && (
          <p>
            {aguardando} registro(s) aguardando envio.{" "}
            {online && (
              <button className="font-semibold underline" onClick={sincronizar}>
                Enviar agora
              </button>
            )}
          </p>
        )}
        {online && aguardando === 0 && <p>Tudo enviado.</p>}
        {atualizadoEm && (
          <p className="mt-1 text-xs opacity-75">Lista atualizada às {horaLocal(atualizadoEm)}</p>
        )}
      </div>

      {comErro.length > 0 && (
        <section className="space-y-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
          <p className="font-semibold">Registros que não puderam ser enviados. Avise o supervisor.</p>
          {comErro.map((r) => (
            <div key={r.client_id} className="flex items-center justify-between gap-2">
              <span>
                {r.titulo}: {r.erro_definitivo}
              </span>
              <button
                className="shrink-0 underline"
                onClick={async () => {
                  if (confirm("Remover este registro do celular? Ele não será enviado.")) await remover(r.client_id);
                }}
              >
                Remover
              </button>
            </div>
          ))}
        </section>
      )}

      {!carregando && tarefas.length === 0 && (
        <p className="cartao text-center text-slate-600">
          {atualizadoEm ? "Nenhuma tarefa para você hoje." : "Conecte-se à internet para baixar suas tarefas."}
        </p>
      )}

      {grupos.map((g) => (
        <section key={g.situacao} className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wide text-slate-500">
            {TITULOS_SITUACAO[g.situacao]} ({g.tarefas.length})
          </h2>
          {g.tarefas.map((t) => {
            const s = situacao(t, agora);
            return (
              <button
                key={t.id}
                onClick={() => abrir(t.id)}
                className={`cartao block w-full border-l-4 text-left ${CORES[s]}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-base font-semibold">{t.titulo}</p>
                    <p className="text-sm text-slate-600">
                      {[t.residente?.nome, t.residente?.quarto && `Quarto ${t.residente.quarto}`, t.local]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <span className="shrink-0 text-lg font-bold tabular-nums">{horaLocal(t.prazo)}</span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {naFila.has(t.id) ? "Guardado no celular, aguardando envio" : NOMES_STATUS[t.status]}
                  {t.status === "pendente" && t.exige_foto !== "nenhuma" && ` · ${NOMES_FOTO[t.exige_foto]}`}
                </p>
              </button>
            );
          })}
        </section>
      ))}
    </main>
  );
}
