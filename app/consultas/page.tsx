import Link from "next/link";
import Avisos from "@/components/Avisos";
import FormConsulta from "@/components/FormConsulta";
import Moldura from "@/components/Moldura";
import { NOMES_STATUS_CONSULTA, NOMES_TIPO_CONSULTA } from "@/lib/agenda";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { dataHoraLocal } from "@/lib/tarefas";
import { dispensarPedido } from "@/app/nutricao/acoes";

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

export default async function Consultas({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string; pedido?: string }> }) {
  const perfil = await exigirPerfil(GESTORES);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data }, { data: residentes }, { data: pessoas }, { data: pedidosBrutos }] = await Promise.all([
    sb
      .from("consultas")
      .select(
        "id, tipo, descricao, local_tipo, data_hora, status, resultado, residente:residentes(nome), acompanhante:perfis!consultas_acompanhante_id_fkey(nome)",
      )
      .gte("data_hora", desde)
      .order("data_hora"),
    sb.from("residentes").select("id, nome").eq("ativo", true).order("nome"),
    sb.from("perfis").select("id, nome").eq("ativo", true).order("nome"),
    sb
      .from("nutricao_documentos")
      .select("id, residente_id, texto, criado_em, residente:residentes(nome)")
      .eq("tipo", "pedido_exame")
      .is("consulta_id", null)
      .eq("dispensado", false)
      .order("criado_em"),
  ]);
  const pedidos = (pedidosBrutos ?? []) as unknown as { id: string; residente_id: string; texto: string; criado_em: string; residente: { nome: string } | null }[];
  const resumo = (t: string) => t.split("\n").map((l) => l.trim()).filter(Boolean).join(", ");
  const pedidoAberto = pedidos.find((p) => p.id === sp.pedido);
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
        {pedidos.length > 0 && (
          <section className="space-y-2">
            <h2 className="font-bold">Pedidos de exame da nutrição para marcar ({pedidos.length})</h2>
            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              {pedidos.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <span>
                    <span className="font-medium">{p.residente?.nome}</span>: {resumo(p.texto)}
                    <span className="block text-sm text-slate-500">Pedido em {dataHoraLocal(p.criado_em)}</span>
                  </span>
                  <span className="flex gap-4 text-sm">
                    <Link href={`/nutricao/documento/${p.id}`} className="text-teal-800 underline">
                      Ver pedido
                    </Link>
                    <Link href={`/consultas?pedido=${p.id}#agendar`} className="font-semibold text-teal-800 underline">
                      Marcar
                    </Link>
                    <form action={dispensarPedido}>
                      <input type="hidden" name="id" value={p.id} />
                      <button className="text-slate-600 underline">Não marcar</button>
                    </form>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <details id="agendar" className="cartao" open={!todas.length || !!pedidoAberto || undefined}>
          <summary className="cursor-pointer font-semibold">
            {pedidoAberto ? `Marcar exame de ${pedidoAberto.residente?.nome}` : "Agendar consulta ou exame"}
          </summary>
          <div className="mt-4">
            <FormConsulta
              key={pedidoAberto?.id ?? "novo"}
              residentes={residentes ?? []}
              pessoas={pessoas ?? []}
              pedido={pedidoAberto ? { id: pedidoAberto.id, residente_id: pedidoAberto.residente_id, descricao: resumo(pedidoAberto.texto) } : undefined}
            />
          </div>
        </details>
        <Lista titulo="Aguardando registro do resultado" itens={semResultado} />
        <Lista titulo="Próximas" itens={proximas} vazio="Nenhuma consulta agendada." />
        <Lista titulo="Últimos 30 dias" itens={recentes} />
      </main>
    </Moldura>
  );
}
