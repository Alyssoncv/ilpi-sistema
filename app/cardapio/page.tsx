import Link from "next/link";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import EnviarCardapio from "@/components/cardapio/EnviarCardapio";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { NOME_REFEICAO, nomeDia, nomeSemana, podeEditarCardapio, REFEICOES, segundaDaSemana, somarDias, type Refeicao } from "@/lib/cardapio";
import { diaLocal } from "@/lib/tarefas";
import { criarCardapioVazio } from "./acoes";

interface Item {
  dia: string;
  refeicao: Refeicao;
  prato: string;
  pastosa: string;
}

function Refeicoes({ itens, horarios }: { itens: Item[]; horarios: Record<string, string> }) {
  if (!itens.length) return <p className="text-slate-500">Sem cardápio lançado para este dia.</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {REFEICOES.map((r) => {
        const i = itens.find((x) => x.refeicao === r.id);
        if (!i) return null;
        return (
          <li key={r.id} className="py-2.5">
            <p className="text-sm font-semibold text-teal-800">
              {horarios[r.id]?.slice(0, 5)} · {NOME_REFEICAO[r.id]}
            </p>
            <p>{i.prato}</p>
            {i.pastosa && (
              <p className="mt-1 inline-block rounded-lg bg-amber-50 px-2 py-0.5 text-sm text-amber-900">Pastosa: {i.pastosa}</p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export default async function Cardapio({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil();
  const sp = await searchParams;
  const editor = podeEditarCardapio(perfil);
  const hoje = diaLocal(new Date());
  const estaSemana = segundaDaSemana(hoje);
  const sb = await supabaseServidor();

  const [{ data: cardapios }, { data: cfg }, { data: residentes }] = await Promise.all([
    sb
      .from("cardapios")
      .select("id, semana, status, publicado_em, itens:cardapio_itens(dia, refeicao, prato, pastosa)")
      .gte("semana", somarDias(estaSemana, editor ? -21 : 0))
      .order("semana"),
    sb.from("config_cozinha").select("*").single(),
    sb.from("residentes").select("nome, quarto, dieta_pastosa, ajuda_alimentar").eq("ativo", true).or("dieta_pastosa.eq.true,ajuda_alimentar.eq.true").order("nome"),
  ]);
  const lista = (cardapios ?? []) as unknown as { id: string; semana: string; status: string; itens: Item[] }[];
  const atual = lista.find((c) => c.semana === estaSemana && c.status === "publicado");
  const proxima = lista.find((c) => c.semana === somarDias(estaSemana, 7) && c.status === "publicado");
  const horarios = Object.fromEntries(REFEICOES.map((r) => [r.id, (cfg?.[`h_${r.id}`] as string) ?? r.padrao]));
  const doDia = (c: typeof atual, dia: string) => (c?.itens ?? []).filter((i) => i.dia === dia);
  const pastosa = (residentes ?? []).filter((r) => r.dieta_pastosa);
  const ajuda = (residentes ?? []).filter((r) => r.ajuda_alimentar);
  const nomes = (rs: { nome: string; quarto: string | null }[]) => rs.map((r) => r.nome + (r.quarto ? ` (${r.quarto})` : "")).join(", ");
  const semanasEscolha = [0, 7, 14].map((d) => {
    const s = somarDias(estaSemana, d);
    return { valor: s, nome: `${d === 0 ? "Esta semana" : d === 7 ? "Próxima semana" : "Daqui a 2 semanas"} (${nomeSemana(s)})` };
  });

  const Semana = ({ c, titulo }: { c: NonNullable<typeof atual>; titulo: string }) => (
    <section className="space-y-2">
      <h2 className="text-lg font-bold">
        {titulo} <span className="font-normal text-slate-500">({nomeSemana(c.semana)})</span>
      </h2>
      {[0, 1, 2, 3, 4, 5, 6].map((d) => {
        const dia = somarDias(c.semana, d);
        if (dia === hoje) return null;
        return (
          <details key={dia} className="cartao">
            <summary className="cursor-pointer font-semibold">{nomeDia(dia)}</summary>
            <div className="mt-2">
              <Refeicoes itens={doDia(c, dia)} horarios={horarios} />
            </div>
          </details>
        );
      })}
    </section>
  );

  return (
    <Moldura perfil={perfil} atual="/cardapio">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <header>
          <h1 className="text-2xl font-bold">Cardápio</h1>
          <p className="text-slate-600">Feito pela nutricionista. As refeições viram tarefas da cozinha com foto do prato pronto.</p>
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <section className="cartao space-y-2">
          <h2 className="text-lg font-bold">Hoje · {nomeDia(hoje)}</h2>
          <Refeicoes itens={doDia(atual, hoje)} horarios={horarios} />
          {(pastosa.length > 0 || ajuda.length > 0) && (
            <div className="space-y-1 border-t border-slate-100 pt-2 text-sm">
              {pastosa.length > 0 && (
                <p>
                  <span className="font-semibold">Dieta pastosa:</span> {nomes(pastosa)}
                </p>
              )}
              {ajuda.length > 0 && (
                <p>
                  <span className="font-semibold">Precisam de ajuda para comer:</span> {nomes(ajuda)}
                </p>
              )}
            </div>
          )}
        </section>

        {editor && (
          <section className="cartao space-y-3">
            <h2 className="text-lg font-bold">Lançar cardápio</h2>
            {!proxima && (
              <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                O cardápio da próxima semana ({nomeSemana(somarDias(estaSemana, 7))}) ainda não foi publicado.
              </p>
            )}
            <EnviarCardapio semanas={semanasEscolha} />
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
              <form action={criarCardapioVazio}>
                <input type="hidden" name="semana" value={somarDias(estaSemana, 7)} />
                <button className="text-teal-800 underline">Digitar a próxima semana sem PDF</button>
              </form>
              <Link href="/cardapio/idosos" className="text-teal-800 underline">
                Idosos com dieta pastosa ou que precisam de ajuda
              </Link>
            </div>
            {lista.length > 0 && (
              <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                {[...lista].reverse().map((c) => (
                  <li key={c.id}>
                    <Link href={`/cardapio/${c.id}`} className="flex min-h-12 items-center justify-between gap-3 px-3 py-2 hover:bg-slate-50">
                      <span className="font-medium">Semana {nomeSemana(c.semana)}</span>
                      <span className={`text-sm font-semibold ${c.status === "publicado" ? "text-emerald-700" : "text-amber-700"}`}>
                        {c.status === "publicado" ? "Publicado" : "Rascunho"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {atual && <Semana c={atual} titulo="Esta semana" />}
        {proxima && <Semana c={proxima} titulo="Próxima semana" />}
      </main>
    </Moldura>
  );
}
