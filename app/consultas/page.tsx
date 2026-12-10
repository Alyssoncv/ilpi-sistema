import Link from "next/link";
import Avisos from "@/components/Avisos";
import FormConsulta from "@/components/FormConsulta";
import Moldura from "@/components/Moldura";
import { NOMES_STATUS_CONSULTA, NOMES_TIPO_CONSULTA } from "@/lib/agenda";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { dataHoraLocal } from "@/lib/tarefas";

interface Linha {
  id: string;
  tipo: string;
  descricao: string;
  local_tipo: string;
  data_hora: string;
  status: string;
  resultado: string | null;
  residente: { nome: string } | null;
  acompanhante: { nome: string } | null;
}

export default async function Consultas({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil(GESTORES);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data }, { data: residentes }, { data: pessoas }] = await Promise.all([
    sb
      .from("consultas")
      .select(
        "id, tipo, descricao, local_tipo, data_hora, status, resultado, residente:residentes(nome), acompanhante:perfis!consultas_acompanhante_id_fkey(nome)",
      )
      .gte("data_hora", desde)
      .order("data_hora"),
    sb.from("residentes").select("id, nome").eq("ativo", true).order("nome"),
    sb.from("perfis").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  const todas = (data ?? []) as unknown as Linha[];
  const agora = new Date().toISOString();
  const proximas = todas.filter((c) => c.data_hora >= agora && c.status === "agendada");
  const semResultado = todas.filter((c) => c.data_hora < agora && c.status === "agendada");
  const recentes = todas.filter((c) => c.status !== "agendada").reverse();

  function Lista({ titulo, itens, vazio }: { titulo: string; itens: Linha[]; vazio?: string }) {
    if (!itens.length && !vazio) return null;
    return (
      <section className="space-y-2">
        <h2 className="font-bold">
          {titulo} ({itens.length})
        </h2>
        {!itens.length && <p className="text-slate-600">{vazio}</p>}
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {itens.map((c) => (
            <li key={c.id}>
              <Link href={`/consultas/${c.id}`} className="flex justify-between gap-3 p-3">
                <span>
                  <span className="font-medium">
                    {c.residente?.nome}: {NOMES_TIPO_CONSULTA[c.tipo]} ({c.descricao})
                  </span>
                  <span className="block text-sm text-slate-500">
                    {[
                      dataHoraLocal(c.data_hora),
                      c.local_tipo === "externa" ? "Fora" : "Na ILPI",
                      c.acompanhante?.nome && `com ${c.acompanhante.nome}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <span className="shrink-0 text-sm text-slate-600">{NOMES_STATUS_CONSULTA[c.status]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <Moldura perfil={perfil} atual="/consultas">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <h1 className="text-xl font-bold">Consultas e exames</h1>
        <Avisos {...sp} />
        <details className="cartao" open={!todas.length || undefined}>
          <summary className="cursor-pointer font-semibold">Agendar consulta ou exame</summary>
          <div className="mt-4">
            <FormConsulta residentes={residentes ?? []} pessoas={pessoas ?? []} />
          </div>
        </details>
        <Lista titulo="Aguardando registro do resultado" itens={semResultado} />
        <Lista titulo="Próximas" itens={proximas} vazio="Nenhuma consulta agendada." />
        <Lista titulo="Últimos 30 dias" itens={recentes} />
      </main>
    </Moldura>
  );
}
