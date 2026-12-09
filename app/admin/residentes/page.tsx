import Link from "next/link";
import Avisos from "@/components/Avisos";
import Cabecalho from "@/components/Cabecalho";
import FormResidente, { type Residente } from "@/components/FormResidente";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";

export default async function Residentes({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil(GESTORES);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const { data } = await sb.from("residentes").select("*").order("ativo", { ascending: false }).order("nome");
  const residentes = (data ?? []) as Residente[];
  const ativos = residentes.filter((r) => r.ativo);
  const porGrau = [1, 2, 3].map((g) => ativos.filter((r) => r.grau_dependencia === g).length);

  return (
    <>
      <Cabecalho perfil={perfil} atual="/admin/residentes" />
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <h1 className="text-xl font-bold">Residentes ({ativos.length} ativos)</h1>
        <p className="text-sm text-slate-600">
          Grau I: {porGrau[0]} · Grau II: {porGrau[1]} · Grau III: {porGrau[2]} · Sem avaliação:{" "}
          {ativos.length - porGrau.reduce((a, b) => a + b, 0)}
        </p>
        <Avisos {...sp} />
        <details className="cartao" open={!residentes.length || undefined}>
          <summary className="cursor-pointer font-semibold">Cadastrar residente</summary>
          <div className="mt-4">
            <FormResidente />
          </div>
        </details>
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {residentes.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/residentes/${r.id}`} className={`flex justify-between gap-3 p-3 ${r.ativo ? "" : "opacity-50"}`}>
                <span>
                  <span className="font-medium">{r.nome}</span>
                  <span className="block text-sm text-slate-500">
                    {[r.quarto && `Quarto ${r.quarto}`, r.grau_dependencia && `Grau ${"I".repeat(r.grau_dependencia)}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                {!r.autoriza_foto && r.ativo && <span className="text-xs text-amber-700">Sem autorização de foto</span>}
              </Link>
            </li>
          ))}
        </ul>
      </main>
    </>
  );
}
