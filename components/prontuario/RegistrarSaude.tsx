"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { enviarSaudeSupabase } from "@/lib/offline/enviador";
import { adicionarSaude, aoMudarSaude, enviarSaude, listarSaude, removerSaude, type RegistroSaude } from "@/lib/offline/filaSaude";
import { CATEGORIAS_INTERCORRENCIA, foraDaFaixa, SINAIS, validarSinais, type Faixas, type TipoSinal } from "@/lib/prontuario";

interface Residente {
  id: string;
  nome: string;
  quarto: string | null;
}

type Aba = "sinais" | "anotacao";

/** Registro rápido de sinais vitais e anotações (evolução ou intercorrência). Funciona sem internet. */
export default function RegistrarSaude({
  perfilId,
  residentes,
  residenteFixo,
  faixas = {},
  complementa,
}: {
  perfilId: string;
  residentes: Residente[];
  residenteFixo?: string;
  faixas?: Record<string, Faixas>;
  complementa?: { id: string; resumo: string };
}) {
  const router = useRouter();
  const [aba, setAba] = useState<Aba>(complementa ? "anotacao" : "sinais");
  const [residente, setResidente] = useState(residenteFixo ?? "");
  const [campos, setCampos] = useState<Partial<Record<TipoSinal, string>>>({});
  const [observacao, setObservacao] = useState("");
  const [tipo, setTipo] = useState<"evolucao" | "intercorrencia">("evolucao");
  const [categoria, setCategoria] = useState("");
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [fila, setFila] = useState<RegistroSaude[]>([]);

  const lerFila = useCallback(async () => setFila((await listarSaude()).filter((r) => r.perfil_id === perfilId)), [perfilId]);
  const sincronizar = useCallback(async () => {
    if (!navigator.onLine) return;
    const n = await enviarSaude(enviarSaudeSupabase, perfilId).catch(() => 0);
    await lerFila();
    if (n > 0) router.refresh();
  }, [lerFila, perfilId, router]);

  useEffect(() => {
    lerFila().then(sincronizar);
    window.addEventListener("online", sincronizar);
    const tira = aoMudarSaude(lerFila);
    const t = setInterval(sincronizar, 2 * 60_000);
    return () => {
      window.removeEventListener("online", sincronizar);
      tira();
      clearInterval(t);
    };
  }, [lerFila, sincronizar]);

  const nomeResidente = residentes.find((r) => r.id === residente)?.nome ?? "";

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setOk(null);
    if (!residente) return setErro("Escolha o residente.");
    const agora = new Date().toISOString();
    if (aba === "sinais") {
      const r = validarSinais(campos);
      if ("erro" in r) return setErro(r.erro);
      const fora = foraDaFaixa(r.valores, faixas[residente]);
      await adicionarSaude({
        client_id: crypto.randomUUID(),
        perfil_id: perfilId,
        tabela: "sinais_vitais",
        dados: { residente_id: residente, medido_em: agora, observacao: observacao.trim() || null, registrado_por: perfilId, ...r.valores },
        descricao: `Sinais de ${nomeResidente}`,
        criado_em: agora,
      });
      setCampos({});
      setObservacao("");
      setOk(
        fora.length
          ? `Salvo. ATENÇÃO: ${fora.map((t) => SINAIS.find((s) => s.tipo === t)?.nome).join(", ")} fora da faixa. A enfermeira e o supervisor serão avisados.`
          : "Sinais salvos.",
      );
    } else {
      if (!texto.trim()) return setErro("Escreva o que aconteceu.");
      if (tipo === "intercorrencia" && !categoria) return setErro("Escolha o tipo de intercorrência.");
      await adicionarSaude({
        client_id: crypto.randomUUID(),
        perfil_id: perfilId,
        tabela: "registros_prontuario",
        dados: {
          residente_id: residente,
          tipo: complementa ? "evolucao" : tipo,
          categoria: !complementa && tipo === "intercorrencia" ? categoria : null,
          texto: texto.trim(),
          ocorrido_em: agora,
          complementa_id: complementa?.id ?? null,
          registrado_por: perfilId,
        },
        descricao: `${complementa ? "Complemento" : tipo === "intercorrencia" ? "Intercorrência" : "Evolução"} de ${nomeResidente}`,
        criado_em: agora,
      });
      setTexto("");
      setCategoria("");
      setOk(tipo === "intercorrencia" && !complementa ? "Intercorrência salva. A enfermeira e o supervisor serão avisados." : "Anotação salva.");
    }
    await lerFila();
    sincronizar();
  }

  const aguardando = fila.filter((r) => !r.erro_definitivo);
  const comErro = fila.filter((r) => r.erro_definitivo);

  return (
    <form onSubmit={salvar} data-sem-retorno className="space-y-3">
      {!complementa && (
        <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1" role="tablist">
          {(["sinais", "anotacao"] as const).map((a) => (
            <button
              key={a}
              type="button"
              role="tab"
              aria-selected={aba === a}
              onClick={() => setAba(a)}
              className={`min-h-11 rounded-lg text-sm font-semibold ${aba === a ? "bg-white text-teal-800 shadow-sm" : "text-slate-600"}`}
            >
              {a === "sinais" ? "Sinais vitais" : "Anotação"}
            </button>
          ))}
        </div>
      )}

      {!residenteFixo && (
        <label className="block">
          <span className="rotulo">Residente</span>
          <select className="campo" value={residente} onChange={(e) => setResidente(e.target.value)}>
            <option value="">Escolha...</option>
            {residentes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nome}
                {r.quarto ? ` (quarto ${r.quarto})` : ""}
              </option>
            ))}
          </select>
        </label>
      )}

      {aba === "sinais" ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            {SINAIS.map((s) => {
              const f = faixas[residente]?.[s.tipo];
              const [min, max] = f ? [f.minimo, f.maximo] : s.padrao;
              return (
                <label key={s.tipo}>
                  <span className="rotulo">
                    {s.nome} <span className="font-normal text-slate-500">({s.unidade})</span>
                  </span>
                  <input
                    className="campo"
                    inputMode="decimal"
                    value={campos[s.tipo] ?? ""}
                    onChange={(e) => setCampos((c) => ({ ...c, [s.tipo]: e.target.value }))}
                    placeholder={`${min ?? ""}–${max ?? ""}`.replace(/\./g, ",")}
                  />
                </label>
              );
            })}
          </div>
          <p className="text-xs text-slate-500">Preencha só o que mediu. Pressão 12 por 8: escreva 120 e 80 (ou 12 e 8).</p>
          <label className="block">
            <span className="rotulo">Observação (opcional)</span>
            <input className="campo" value={observacao} onChange={(e) => setObservacao(e.target.value)} />
          </label>
        </>
      ) : (
        <>
          {complementa ? (
            <p className="rounded-lg bg-slate-100 p-2 text-sm text-slate-700">Complementando: {complementa.resumo}</p>
          ) : (
            <div className="flex gap-4">
              <label className="flex min-h-11 items-center gap-2">
                <input type="radio" className="h-5 w-5" checked={tipo === "evolucao"} onChange={() => setTipo("evolucao")} />
                Evolução (dia a dia)
              </label>
              <label className="flex min-h-11 items-center gap-2">
                <input type="radio" className="h-5 w-5" checked={tipo === "intercorrencia"} onChange={() => setTipo("intercorrencia")} />
                Intercorrência
              </label>
            </div>
          )}
          {!complementa && tipo === "intercorrencia" && (
            <label className="block">
              <span className="rotulo">O que aconteceu</span>
              <select className="campo" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                <option value="">Escolha...</option>
                {CATEGORIAS_INTERCORRENCIA.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          )}
          <label className="block">
            <span className="rotulo">Descrição</span>
            <textarea
              className="campo"
              rows={4}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              placeholder={tipo === "intercorrencia" ? "Ex.: caiu ao levantar da cama às 14h, sem ferimento aparente, avisado o supervisor." : "Ex.: aceitou bem o almoço, passou a tarde tranquila."}
            />
          </label>
        </>
      )}

      {erro && <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{erro}</p>}
      {ok && <p className={`rounded-lg p-3 text-sm ${ok.includes("ATENÇÃO") ? "bg-rose-50 font-semibold text-rose-800" : "bg-emerald-50 text-emerald-900"}`}>{ok}</p>}
      <button className="botao w-full">Salvar</button>

      {aguardando.length > 0 && (
        <p className="text-sm text-sky-800">
          {aguardando.length === 1 ? "1 registro aguardando internet para enviar." : `${aguardando.length} registros aguardando internet para enviar.`}
        </p>
      )}
      {comErro.map((r) => (
        <p key={r.client_id} className="text-sm text-rose-800">
          Não enviado ({r.descricao}): {r.erro_definitivo}{" "}
          <button type="button" className="underline" onClick={() => removerSaude(r.client_id)}>
            Remover
          </button>
        </p>
      ))}
    </form>
  );
}
