import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { nomeDia, nomeSemana, podeEditarCardapio, REFEICOES, somarDias, type Refeicao } from "@/lib/cardapio";
import { apagarRascunho, salvarCardapio } from "../acoes";

interface Vespera {
  id: string;
  dia: string;
  horario: string;
  texto: string;
}

export default async function EditarCardapio({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil();
  if (!podeEditarCardapio(perfil)) redirect("/cardapio");
  const { id } = await params;
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: card }, { data: itens }, { data: vesperas }, { data: cfg }] = await Promise.all([
    sb.from("cardapios").select("id, semana, status, arquivo, publicado_em").eq("id", id).maybeSingle(),
    sb.from("cardapio_itens").select("dia, refeicao, prato, pastosa").eq("cardapio_id", id),
    sb.from("cardapio_vespera").select("id, dia, horario, texto").eq("cardapio_id", id).order("dia").order("horario"),
    sb.from("config_cozinha").select("area_cozinha_id, h_vespera").single(),
  ]);
  if (!card) notFound();
  const publicado = card.status === "publicado";
  const valor = (dia: string, ref: Refeicao) =>
    (itens ?? []).find((i) => i.dia === dia && i.refeicao === ref) as { prato: string; pastosa: string } | undefined;
  let pdf: string | null = null;
  if (card.arquivo) {
    const { data } = await sb.storage.from("documentos").createSignedUrl(card.arquivo, 600);
    pdf = data?.signedUrl ?? null;
  }
  // Véspera pode cair do domingo anterior até o sábado da semana.
  const diasVespera = [-1, 0, 1, 2, 3, 4, 5].map((d) => somarDias(card.semana, d));
  const linhasVespera: (Vespera | null)[] = [...((vesperas ?? []) as Vespera[]), null, null];

  return (
    <Moldura perfil={perfil} atual="/cardapio">
      <main className="mx-auto max-w-5xl space-y-4 p-4 pb-16">
        <Link href="/cardapio" className="text-sm font-semibold text-teal-800">
          ← Cardápio
        </Link>
        <header className="flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-2xl font-bold">Semana {nomeSemana(card.semana)}</h1>
          <span className={`font-semibold ${publicado ? "text-emerald-700" : "text-amber-700"}`}>
            {publicado ? "Publicado" : "Rascunho: a equipe ainda não vê"}
          </span>
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />
        {!cfg?.area_cozinha_id && (
          <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
            Falta escolher a área da cozinha em Configurações. Sem ela, o cardápio não pode ser publicado.
          </p>
        )}
        {pdf && (
          <a href={pdf} target="_blank" rel="noopener" className="inline-block text-sm text-teal-800 underline">
            Abrir o PDF enviado para comparar
          </a>
        )}

        <form action={salvarCardapio} className="space-y-4">
          <input type="hidden" name="id" value={card.id} />
          {[0, 1, 2, 3, 4, 5, 6].map((d) => {
            const dia = somarDias(card.semana, d);
            return (
              <fieldset key={d} className="cartao space-y-3">
                <legend className="sr-only">{nomeDia(dia)}</legend>
                <h2 className="text-lg font-bold">{nomeDia(dia)}</h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {REFEICOES.map((r) => {
                    const v = valor(dia, r.id);
                    return (
                      <div key={r.id} className="space-y-1.5 rounded-xl border border-slate-200 p-3">
                        <label className="block">
                          <span className="rotulo">{r.nome}</span>
                          <textarea name={`prato_${d}_${r.id}`} className="campo min-h-16" defaultValue={v?.prato ?? ""} />
                        </label>
                        <label className="block">
                          <span className="mb-1 block text-xs font-medium text-amber-800">Versão pastosa (boca)</span>
                          <input name={`pastosa_${d}_${r.id}`} className="campo !py-1.5 text-sm" defaultValue={v?.pastosa ?? ""} />
                        </label>
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            );
          })}

          <fieldset className="cartao space-y-3">
            <legend className="sr-only">Tarefas de véspera</legend>
            <h2 className="text-lg font-bold">Tarefas de véspera</h2>
            <p className="text-sm text-slate-600">
              Sugeridas pelo cardápio. Ajuste o que precisar; para tirar uma, apague o texto. Avisam no celular da cozinha.
            </p>
            {linhasVespera.map((v, i) => (
              <div key={v?.id ?? `nova-${i}`} className="grid gap-2 sm:grid-cols-[11rem_7rem_1fr]">
                <input type="hidden" name="v_id" value={v?.id ?? ""} />
                <select name="v_dia" className="campo" defaultValue={v?.dia ?? diasVespera[0]} aria-label="Dia">
                  {diasVespera.map((dia) => (
                    <option key={dia} value={dia}>
                      {nomeDia(dia)}
                    </option>
                  ))}
                </select>
                <input
                  type="time"
                  name="v_hora"
                  className="campo"
                  defaultValue={(v?.horario ?? cfg?.h_vespera ?? "14:00").slice(0, 5)}
                  aria-label="Horário"
                />
                <input name="v_texto" className="campo" defaultValue={v?.texto ?? ""} placeholder={v ? "" : "Nova tarefa de véspera"} aria-label="O que fazer" />
              </div>
            ))}
          </fieldset>

          <div className="sticky bottom-0 -mx-4 flex flex-wrap gap-3 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur">
            {publicado ? (
              <button className="botao" name="acao" value="salvar">
                Salvar e atualizar as tarefas
              </button>
            ) : (
              <>
                <button className="botao" name="acao" value="publicar">
                  Publicar e criar as tarefas
                </button>
                <button className="botao-secundario" name="acao" value="salvar">
                  Salvar rascunho
                </button>
              </>
            )}
          </div>
        </form>

        {!publicado && (
          <form action={apagarRascunho}>
            <input type="hidden" name="id" value={card.id} />
            <button className="text-sm text-rose-700 underline">Apagar este rascunho</button>
          </form>
        )}
      </main>
    </Moldura>
  );
}
