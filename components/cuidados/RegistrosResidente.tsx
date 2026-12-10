"use client";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { enviarSaudeSupabase } from "@/lib/offline/enviador";
import { adicionarSaude, aoMudarSaude, enviarSaude, listarSaude, type RegistroSaude, type TabelaSaude } from "@/lib/offline/filaSaude";
import { REFEICOES, type Refeicao } from "@/lib/cardapio";
import { ACEITACOES, GOLES, POSICOES, proximoDecubito, TIPOS_BANHO } from "@/lib/cuidados";

export interface EstadoDia {
  dia: string;
  refeicoes: Partial<Record<Refeicao, number>>;
  totalAgua: number;
  metaAgua: number;
  banhos: number;
  ultimoDecubito: { momento: string; posicao: string } | null;
  decubitoHoras: number | null;
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

/** Registros do dia de um residente. Tudo vai para a fila do celular e sobe quando houver internet. */
export default function RegistrosResidente({ perfilId, residente, estado }: { perfilId: string; residente: { id: string; nome: string }; estado: EstadoDia }) {
  const router = useRouter();
  const [fila, setFila] = useState<RegistroSaude[]>([]);
  const [ok, setOk] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [outroMl, setOutroMl] = useState("");
  const [banho, setBanho] = useState({ tipo: "aspersao", oral: false, unhas: false, roupa: false, pele: false, peleObs: "", obs: "" });
  const [posicao, setPosicao] = useState("");
  const [peleDec, setPeleDec] = useState({ alterada: false, obs: "" });

  const lerFila = useCallback(
    async () => setFila((await listarSaude()).filter((r) => r.perfil_id === perfilId && r.dados.residente_id === residente.id && r.tabela !== "sinais_vitais" && r.tabela !== "registros_prontuario")),
    [perfilId, residente.id],
  );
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
    const t = setInterval(sincronizar, 60_000);
    return () => {
      window.removeEventListener("online", sincronizar);
      tira();
      clearInterval(t);
    };
  }, [lerFila, sincronizar]);

  useEffect(() => {
    if (!ok) return;
    const t = setTimeout(() => setOk(null), 3500);
    return () => clearTimeout(t);
  }, [ok]);

  // Junta o que veio do servidor com o que ainda está no celular.
  const pend = (t: TabelaSaude) => fila.filter((r) => r.tabela === t && !r.erro_definitivo);
  const refeicoes = { ...estado.refeicoes };
  for (const r of pend("registros_alimentacao").sort((a, b) => a.criado_em.localeCompare(b.criado_em)))
    if (r.dados.dia === estado.dia) refeicoes[r.dados.refeicao as Refeicao] = r.dados.aceitacao as number;
  const totalAgua = estado.totalAgua + pend("registros_hidratacao").reduce((s, r) => s + (r.dados.ml as number), 0);
  const banhos = estado.banhos + pend("registros_higiene").length;
  const decPend = pend("registros_decubito").sort((a, b) => b.criado_em.localeCompare(a.criado_em))[0];
  const ultimoDec = decPend ? { momento: decPend.dados.momento as string, posicao: decPend.dados.posicao as string } : estado.ultimoDecubito;
  const proximo = proximoDecubito(ultimoDec?.momento ?? null, estado.decubitoHoras, new Date());
  const pct = Math.min(100, Math.round((totalAgua / estado.metaAgua) * 100));
  const comErro = fila.filter((r) => r.erro_definitivo);

  async function registrar(tabela: TabelaSaude, dados: Record<string, unknown>, descricao: string, msg: string) {
    setErro(null);
    const agora = new Date().toISOString();
    await adicionarSaude({
      client_id: crypto.randomUUID(),
      perfil_id: perfilId,
      tabela,
      dados: { residente_id: residente.id, registrado_por: perfilId, ...dados },
      descricao: `${descricao} de ${residente.nome}`,
      criado_em: agora,
    });
    setOk(navigator.onLine ? msg : `${msg} Sem internet: envio quando voltar.`);
    sincronizar();
  }

  const botao = (ativo: boolean) =>
    `min-h-12 flex-1 rounded-lg border px-2 text-sm font-semibold transition-transform active:scale-[0.96] ${
      ativo ? "border-teal-700 bg-teal-700 text-white" : "border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
    }`;

  return (
    <div className="space-y-4">
      {ok && (
        <p role="status" className="sticky top-24 z-10 rounded-xl bg-teal-700 p-3 text-center font-semibold text-white shadow-lg">
          {ok}
        </p>
      )}
      {erro && <p className="rounded-xl bg-rose-50 p-3 font-semibold text-rose-900">{erro}</p>}
      {fila.length > 0 && (
        <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          {fila.length - comErro.length} registro(s) esperando internet para enviar.
          {comErro.length > 0 && ` ${comErro.length} recusado(s): ${comErro[0].erro_definitivo}`}
        </p>
      )}

      <section className="cartao space-y-3">
        <h2 className="text-lg font-bold">Alimentação: quanto comeu</h2>
        {REFEICOES.map((r) => (
          <div key={r.id} className="space-y-1">
            <p className="text-sm font-medium">
              {r.nome}
              {refeicoes[r.id] !== undefined && <span className={refeicoes[r.id]! < 50 ? "text-rose-700" : "text-teal-800"}> · {refeicoes[r.id]}%</span>}
            </p>
            <div className="flex gap-1.5">
              {ACEITACOES.map((v) => (
                <button
                  key={v}
                  type="button"
                  className={botao(refeicoes[r.id] === v)}
                  onClick={() =>
                    registrar("registros_alimentacao", { dia: estado.dia, refeicao: r.id, aceitacao: v }, r.nome, `${r.nome}: ${v}% salvo.${v < 50 ? " A nutricionista será avisada." : ""}`)
                  }
                >
                  {v}%
                </button>
              ))}
            </div>
          </div>
        ))}
        <p className="text-xs text-slate-500">Errou? Toque no valor certo: vale o último.</p>
      </section>

      <section className="cartao space-y-3">
        <h2 className="text-lg font-bold">Água</h2>
        <div>
          <p className="flex justify-between font-semibold">
            <span>{totalAgua} mL</span>
            <span className="text-slate-600">meta {estado.metaAgua} mL</span>
          </p>
          <div className="mt-1 h-3 rounded-full bg-slate-100" aria-hidden="true">
            <div className={`h-3 rounded-full ${pct >= 100 ? "bg-teal-600" : "bg-sky-500"}`} style={{ width: `${pct}%` }} />
          </div>
        </div>
        <div className="flex gap-2">
          {GOLES.map((ml) => (
            <button key={ml} type="button" className={botao(false)} onClick={() => registrar("registros_hidratacao", { momento: new Date().toISOString(), ml }, "Água", `+${ml} mL salvo.`)}>
              +{ml} mL
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const ml = Number(outroMl);
            if (!Number.isInteger(ml) || ml < 10 || ml > 1500) return setErro("Quantidade entre 10 e 1.500 mL.");
            setOutroMl("");
            registrar("registros_hidratacao", { momento: new Date().toISOString(), ml }, "Água", `+${ml} mL salvo.`);
          }}
        >
          <input value={outroMl} onChange={(e) => setOutroMl(e.target.value)} inputMode="numeric" className="campo" placeholder="Outra quantidade (mL)" aria-label="Outra quantidade em mL" />
          <button className="botao-secundario">Somar</button>
        </form>
      </section>

      <section className="cartao space-y-3">
        <h2 className="text-lg font-bold">Banho e higiene {banhos > 0 && <span className="text-sm font-normal text-teal-800">· {banhos} registrado(s) hoje</span>}</h2>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (banho.pele && !banho.peleObs.trim()) return setErro("Descreva o que viu na pele.");
            registrar(
              "registros_higiene",
              {
                momento: new Date().toISOString(),
                tipo: banho.tipo,
                higiene_oral: banho.oral,
                unhas: banho.unhas,
                troca_roupa: banho.roupa,
                pele_alterada: banho.pele,
                pele_obs: banho.pele ? banho.peleObs.trim() : null,
                observacao: banho.obs.trim() || null,
              },
              "Banho",
              banho.pele ? "Banho salvo. A lesão de pele foi para o prontuário e a enfermeira será avisada." : "Banho salvo.",
            );
            setBanho({ tipo: "aspersao", oral: false, unhas: false, roupa: false, pele: false, peleObs: "", obs: "" });
          }}
        >
          <div className="flex gap-2">
            {TIPOS_BANHO.map(([v, t]) => (
              <button key={v} type="button" className={botao(banho.tipo === v)} onClick={() => setBanho({ ...banho, tipo: v })}>
                {t}
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                ["oral", "Higiene oral"],
                ["unhas", "Unhas cortadas/limpas"],
                ["roupa", "Troca de roupa"],
              ] as const
            ).map(([k, t]) => (
              <label key={k} className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50">
                <input type="checkbox" className="h-5 w-5" checked={banho[k]} onChange={(e) => setBanho({ ...banho, [k]: e.target.checked })} />
                {t}
              </label>
            ))}
          </div>
          <label className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 has-[:checked]:border-rose-500 has-[:checked]:bg-rose-50">
            <input type="checkbox" className="h-5 w-5" checked={banho.pele} onChange={(e) => setBanho({ ...banho, pele: e.target.checked })} />
            Pele com vermelhidão, ferida, coceira ou mancha
          </label>
          {banho.pele && <input className="campo" value={banho.peleObs} onChange={(e) => setBanho({ ...banho, peleObs: e.target.value })} placeholder="O que e onde (ex.: vermelhidão no cóccix)" aria-label="Descrição da pele" />}
          <input className="campo" value={banho.obs} onChange={(e) => setBanho({ ...banho, obs: e.target.value })} placeholder="Observação (opcional)" aria-label="Observação do banho" />
          <button className="botao w-full sm:w-auto">Salvar banho</button>
        </form>
      </section>

      {estado.decubitoHoras && (
        <section className="cartao space-y-3">
          <h2 className="text-lg font-bold">Mudança de decúbito (a cada {estado.decubitoHoras} h)</h2>
          <p className={proximo?.atrasado ? "font-semibold text-rose-700" : "text-slate-700"}>
            {ultimoDec ? `Última: ${POSICOES.find(([p]) => p === ultimoDec.posicao)?.[1]} às ${hora(ultimoDec.momento)}. ` : "Nenhuma mudança registrada nas últimas 24 h. "}
            {proximo && (proximo.atrasado ? "Atrasada!" : `Próxima às ${hora(proximo.quando.toISOString())}.`)}
          </p>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!posicao) return setErro("Escolha a nova posição.");
              if (peleDec.alterada && !peleDec.obs.trim()) return setErro("Descreva o que viu na pele.");
              registrar(
                "registros_decubito",
                { momento: new Date().toISOString(), posicao, pele_alterada: peleDec.alterada, pele_obs: peleDec.alterada ? peleDec.obs.trim() : null },
                "Decúbito",
                "Mudança de decúbito salva.",
              );
              setPosicao("");
              setPeleDec({ alterada: false, obs: "" });
            }}
          >
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {POSICOES.map(([v, t]) => (
                <button key={v} type="button" className={botao(posicao === v)} onClick={() => setPosicao(v)}>
                  {t}
                </button>
              ))}
            </div>
            <label className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 has-[:checked]:border-rose-500 has-[:checked]:bg-rose-50">
              <input type="checkbox" className="h-5 w-5" checked={peleDec.alterada} onChange={(e) => setPeleDec({ ...peleDec, alterada: e.target.checked })} />
              Pele alterada
            </label>
            {peleDec.alterada && <input className="campo" value={peleDec.obs} onChange={(e) => setPeleDec({ ...peleDec, obs: e.target.value })} placeholder="O que e onde" aria-label="Descrição da pele" />}
            <button className="botao w-full sm:w-auto">Registrar mudança</button>
          </form>
        </section>
      )}
    </div>
  );
}
