import Link from "next/link";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import ItemPrescricao, { CAMPOS_PRESCRICAO, type Prescricao } from "@/components/receitas/ItemPrescricao";
import { exigirMedicacao } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";

export default async function Receitas({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const { perfil, acesso } = await exigirMedicacao();
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: aguardando }, { data: ativas }, { data: residentes }] = await Promise.all([
    sb.from("prescricoes").select(CAMPOS_PRESCRICAO).eq("status", "aguardando").order("criado_em"),
    sb.from("prescricoes").select("residente_id").eq("status", "ativa"),
    sb.from("residentes").select("id, nome, quarto").eq("ativo", true).order("nome"),
  ]);
  const pendentes = (aguardando ?? []) as unknown as Prescricao[];
  const contagem = new Map<string, number>();
  for (const a of ativas ?? []) contagem.set(a.residente_id, (contagem.get(a.residente_id) ?? 0) + 1);

  return (
    <Moldura perfil={perfil} atual="/receitas">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <header>
          <h1 className="text-2xl font-bold">Receitas</h1>
          <p className="text-slate-600">
            Cada remédio cadastrado só entra na medicação do dia depois que a enfermeira aprovar.
          </p>
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        {pendentes.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-bold">
              {acesso.aprovar ? "Aguardando sua aprovação" : "Aguardando aprovação da enfermeira"} ({pendentes.length})
            </h2>
            {pendentes.map((p) => (
              <div key={p.id} className="space-y-1">
                {p.residente?.alergias && (
                  <p className="text-sm font-semibold text-rose-700">
                    {p.residente.nome}: alergia a {p.residente.alergias}
                  </p>
                )}
                <ItemPrescricao p={p} podeAprovar={acesso.aprovar} podeSuspender={acesso.cadastrar} voltar="/receitas" mostrarResidente />
                <Link href={`/receitas/${p.residente_id}`} className="block px-1 text-sm text-teal-800 underline">
                  Ver receita e foto de {p.residente?.nome}
                </Link>
              </div>
            ))}
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-lg font-bold">Residentes</h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {(residentes ?? []).map((r) => (
              <li key={r.id}>
                <Link href={`/receitas/${r.id}`} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 hover:bg-slate-50">
                  <span>
                    <span className="font-medium">{r.nome}</span>
                    {r.quarto && <span className="text-sm text-slate-500"> · Quarto {r.quarto}</span>}
                  </span>
                  <span className="text-sm text-slate-600">
                    {contagem.get(r.id) ? `${contagem.get(r.id)} ${contagem.get(r.id) === 1 ? "remédio" : "remédios"}` : "Sem remédios"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </Moldura>
  );
}
