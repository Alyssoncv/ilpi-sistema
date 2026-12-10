import Link from "next/link";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { REFEICOES, type Refeicao } from "@/lib/cardapio";
import { META_AGUA_PADRAO, mediaAceitacao, proximoDecubito, ultimaPorRefeicao } from "@/lib/cuidados";
import { diaLocal, horaLocal, limitesDoDia } from "@/lib/tarefas";

export default async function Cuidados({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string; q?: string }> }) {
  const perfil = await exigirPerfil();
  const sp = await searchParams;
  const hoje = diaLocal(new Date());
  const { inicio, fim } = limitesDoDia(hoje);
  const desdeDecubito = new Date(Date.now() - 24 * 3600_000).toISOString();
  const sb = await supabaseServidor();
  const [{ data: residentes }, { data: metas }, { data: alim }, { data: agua }, { data: banhos }, { data: dec }] = await Promise.all([
    sb.from("residentes").select("id, nome, quarto").eq("ativo", true).order("quarto").order("nome"),
    sb.from("metas_cuidado").select("residente_id, meta_agua_ml, decubito_horas"),
    sb.from("registros_alimentacao").select("residente_id, refeicao, aceitacao, registrado_em").eq("dia", hoje),
    sb.from("registros_hidratacao").select("residente_id, ml").gte("momento", inicio).lt("momento", fim),
    sb.from("registros_higiene").select("residente_id").gte("momento", inicio).lt("momento", fim),
    sb.from("registros_decubito").select("residente_id, momento").gte("momento", desdeDecubito).order("momento", { ascending: false }),
  ]);
  const meta = new Map((metas ?? []).map((m) => [m.residente_id, m]));
  const agora = new Date();
  const busca = (sp.q ?? "").trim().toLowerCase();
  const linhas = (residentes ?? [])
    .filter((r) => !busca || r.nome.toLowerCase().includes(busca) || (r.quarto ?? "").toLowerCase() === busca)
    .map((r) => {
      const m = meta.get(r.id);
      const refeicoes = ultimaPorRefeicao((alim ?? []).filter((a) => a.residente_id === r.id) as { refeicao: Refeicao; aceitacao: number; registrado_em: string }[]);
      const total = (agua ?? []).filter((a) => a.residente_id === r.id).reduce((s, a) => s + a.ml, 0);
      const metaAgua = m?.meta_agua_ml ?? META_AGUA_PADRAO;
      const ultimoDec = (dec ?? []).find((d) => d.residente_id === r.id)?.momento ?? null;
      return {
        ...r,
        refeicoes,
        media: mediaAceitacao(refeicoes),
        baixa: Object.values(refeicoes).some((v) => (v ?? 100) < 50),
        total,
        metaAgua,
        banho: (banhos ?? []).some((b) => b.residente_id === r.id),
        decubito: proximoDecubito(ultimoDec, m?.decubito_horas ?? null, agora),
      };
    });
  const atrasadosDec = linhas.filter((l) => l.decubito?.atrasado).length;

  return (
    <Moldura perfil={perfil} atual="/cuidados">
      <main className="mx-auto max-w-5xl space-y-4 p-4 pb-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Registros do dia</h1>
            <p className="text-slate-600">Alimentação, água, banho e mudança de decúbito. Toque no residente para registrar.</p>
          </div>
          {podeEditarFicha(perfil) && (
            <div className="flex flex-wrap gap-2">
              <Link href="/cuidados/atividades" className="botao-secundario">
                Atividades
              </Link>
              <Link href="/cuidados/planilhas" className="botao-secundario">
                Planilhas
              </Link>
            </div>
          )}
        </div>
        <Avisos aviso={sp.aviso} erro={sp.erro} />
        {atrasadosDec > 0 && (
          <p className="rounded-xl bg-rose-50 p-3 font-semibold text-rose-900">
            {atrasadosDec === 1 ? "1 residente está" : `${atrasadosDec} residentes estão`} com a mudança de decúbito atrasada.
          </p>
        )}
        <form className="flex gap-2">
          <input name="q" defaultValue={sp.q ?? ""} className="campo" placeholder="Buscar por nome ou quarto" aria-label="Buscar residente" />
          <button className="botao-secundario">Buscar</button>
        </form>

        {linhas.length === 0 && <p className="cartao text-slate-600">Nenhum residente encontrado.</p>}
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {linhas.map((l) => {
            const pct = Math.min(100, Math.round((l.total / l.metaAgua) * 100));
            return (
              <li key={l.id}>
                <Link href={`/cuidados/${l.id}`} className="cartao block space-y-2 transition-transform active:scale-[0.98]">
                  <p className="flex items-baseline justify-between gap-2">
                    <span className="font-bold">{l.nome}</span>
                    {l.quarto && <span className="shrink-0 text-sm text-slate-500">Quarto {l.quarto}</span>}
                  </p>
                  <div>
                    <p className="flex justify-between text-sm">
                      <span>Água</span>
                      <span className={l.total >= l.metaAgua ? "font-semibold text-teal-800" : "text-slate-600"}>
                        {l.total} de {l.metaAgua} mL
                      </span>
                    </p>
                    <div className="mt-1 h-2 rounded-full bg-slate-100" aria-hidden="true">
                      <div className={`h-2 rounded-full ${pct >= 100 ? "bg-teal-600" : "bg-sky-500"}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <p className="text-sm">
                    <span className={l.baixa ? "font-semibold text-rose-700" : ""}>
                      Refeições {Object.keys(l.refeicoes).length} de {REFEICOES.length}
                      {l.media !== null && `, média ${l.media}%`}
                    </span>
                    {" · "}
                    <span className={l.banho ? "text-teal-800" : "text-slate-500"}>{l.banho ? "Banho feito" : "Sem banho hoje"}</span>
                  </p>
                  {l.decubito && (
                    <p className={`text-sm ${l.decubito.atrasado ? "font-semibold text-rose-700" : "text-slate-600"}`}>
                      Decúbito: {l.decubito.atrasado ? "atrasado" : `próxima às ${horaLocal(l.decubito.quando.toISOString())}`}
                    </p>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </main>
    </Moldura>
  );
}
