import Link from "next/link";
import { redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { veProntuario } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { CORES_CLASSIFICACAO, NOMES_CLASSIFICACAO, proximaMan, type Classificacao } from "@/lib/nutricao";
import { diaLocal } from "@/lib/tarefas";

function dataBr(d: string) {
  return d.split("-").reverse().join("/");
}

export default async function Nutricao({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil();
  if (!veProntuario(perfil)) redirect("/");
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: residentes }, { data: avaliacoes }] = await Promise.all([
    sb.from("residentes").select("id, nome, quarto, dieta_pastosa, ajuda_alimentar").eq("ativo", true).order("nome"),
    sb.from("avaliacoes_man").select("residente_id, avaliado_em, classificacao, pontos_triagem, pontos_total").order("avaliado_em", { ascending: false }),
  ]);
  const ultima = new Map<string, { avaliado_em: string; classificacao: Classificacao; pontos_triagem: number; pontos_total: number | null }>();
  for (const a of avaliacoes ?? []) if (!ultima.has(a.residente_id)) ultima.set(a.residente_id, a);
  const hoje = diaLocal(new Date());
  const linhas = (residentes ?? []).map((r) => {
    const u = ultima.get(r.id);
    const proxima = u ? proximaMan(u.avaliado_em) : null;
    return { ...r, u, proxima, vencida: !proxima || proxima <= hoje };
  });
  linhas.sort((a, b) => Number(b.vencida) - Number(a.vencida) || (a.proxima ?? "").localeCompare(b.proxima ?? "") || a.nome.localeCompare(b.nome));
  const vencidas = linhas.filter((l) => l.vencida).length;

  return (
    <Moldura perfil={perfil} atual="/nutricao">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <header>
          <h1 className="text-2xl font-bold">Nutrição</h1>
          <p className="text-slate-600">MAN a cada 2 meses, estado do idoso, receituário e pedido de exames.</p>
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />
        {vencidas > 0 && (
          <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
            {vencidas === 1 ? "1 idoso está" : `${vencidas} idosos estão`} com a MAN vencida ou sem avaliação.
          </p>
        )}
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {linhas.map((l) => (
            <li key={l.id}>
              <Link href={`/nutricao/${l.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-x-3 gap-y-1 px-4 py-2 hover:bg-slate-50">
                <span>
                  <span className="font-medium">{l.nome}</span>
                  {l.quarto && <span className="text-sm text-slate-500"> · Quarto {l.quarto}</span>}
                  <span className="block text-sm text-slate-500">
                    {[l.dieta_pastosa && "Dieta pastosa", l.ajuda_alimentar && "Precisa de ajuda para comer"].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  {l.u && (
                    <span className={`rounded-lg px-2 py-0.5 ${CORES_CLASSIFICACAO[l.u.classificacao]}`}>{NOMES_CLASSIFICACAO[l.u.classificacao]}</span>
                  )}
                  <span className={l.vencida ? "font-semibold text-rose-700" : "text-slate-600"}>
                    {!l.u ? "Sem MAN" : l.vencida ? `MAN vencida (${dataBr(l.u.avaliado_em)})` : `Próxima MAN ${dataBr(l.proxima!)}`}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {!linhas.length && <p className="text-slate-500">Nenhum residente cadastrado.</p>}
      </main>
    </Moldura>
  );
}
