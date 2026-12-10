import Link from "next/link";
import { redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { podeEditarCardapio } from "@/lib/cardapio";
import { salvarMarcacoes } from "../acoes";

export default async function MarcacoesIdosos({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil();
  if (!podeEditarCardapio(perfil)) redirect("/cardapio");
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const { data: residentes } = await sb
    .from("residentes")
    .select("id, nome, quarto, dieta_pastosa, ajuda_alimentar")
    .eq("ativo", true)
    .order("nome");

  return (
    <Moldura perfil={perfil} atual="/cardapio">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href="/cardapio" className="text-sm font-semibold text-teal-800">
          ← Cardápio
        </Link>
        <header>
          <h1 className="text-2xl font-bold">Dieta pastosa e ajuda para comer</h1>
          <p className="text-slate-600">
            Os nomes marcados aparecem nas tarefas da cozinha (dieta pastosa) e na tarefa dos cuidadores (ajudar na refeição).
          </p>
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />
        <form action={salvarMarcacoes} className="space-y-3">
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {(residentes ?? []).map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2">
                <span className="min-w-40 flex-1">
                  <span className="font-medium">{r.nome}</span>
                  {r.quarto && <span className="text-sm text-slate-500"> · Quarto {r.quarto}</span>}
                </span>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" name="pastosa" value={r.id} defaultChecked={r.dieta_pastosa} className="h-5 w-5" />
                  Dieta pastosa
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" name="ajuda" value={r.id} defaultChecked={r.ajuda_alimentar} className="h-5 w-5" />
                  Precisa de ajuda para comer
                </label>
              </li>
            ))}
          </ul>
          {!residentes?.length && <p className="text-slate-500">Nenhum residente cadastrado.</p>}
          <button className="botao w-full sm:w-auto">Salvar</button>
        </form>
      </main>
    </Moldura>
  );
}
