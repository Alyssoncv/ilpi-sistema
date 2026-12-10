import Link from "next/link";
import { redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { ENGAJAMENTO, TIPOS_ATIVIDADE } from "@/lib/cuidados";
import { FUSO } from "@/lib/tarefas";
import { salvarAtividade } from "../acoes";

interface Atividade {
  id: string;
  titulo: string;
  tipo: string;
  realizada_em: string;
  observacao: string | null;
  autor: { nome: string } | null;
  participacoes: { participou: boolean; motivo: string | null; engajamento: string | null; residente: { nome: string } | null }[];
}

export default async function Atividades({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string; nova?: string }> }) {
  const perfil = await exigirPerfil();
  if (!podeEditarFicha(perfil)) redirect("/cuidados");
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const desde = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [{ data: residentes }, { data }] = await Promise.all([
    sb.from("residentes").select("id, nome, quarto").eq("ativo", true).order("nome"),
    sb
      .from("atividades")
      .select("id, titulo, tipo, realizada_em, observacao, autor:perfis!atividades_registrado_por_fkey(nome), participacoes:atividade_participacoes(participou, motivo, engajamento, residente:residentes(nome))")
      .gte("realizada_em", desde)
      .order("realizada_em", { ascending: false }),
  ]);
  const lista = (data ?? []) as unknown as Atividade[];
  const agora = new Intl.DateTimeFormat("sv-SE", { timeZone: FUSO, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date()).replace(" ", "T");
  const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: FUSO, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  return (
    <Moldura perfil={perfil} atual="/cuidados">
      <main className="mx-auto max-w-4xl space-y-4 p-4 pb-16">
        <Link href="/cuidados" className="text-sm font-semibold text-teal-800">
          ← Registros do dia
        </Link>
        <h1 className="text-2xl font-bold">Atividades</h1>
        <p className="text-slate-600">Participação é sempre voluntária: a recusa é respeitada e registrada (RDC 502, art. 6º).</p>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        {sp.nova === "1" ? (
          <form action={salvarAtividade} className="cartao space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="rotulo">Atividade</span>
                <input name="titulo" className="campo" placeholder="Ex.: Bingo, alongamento, oficina de crochê" required />
              </label>
              <label>
                <span className="rotulo">Tipo</span>
                <select name="tipo" className="campo" required defaultValue="">
                  <option value="" disabled>
                    Escolha
                  </option>
                  {TIPOS_ATIVIDADE.map(([v, t]) => (
                    <option key={v} value={v}>{t}</option>
                  ))}
                </select>
              </label>
              <label>
                <span className="rotulo">Data e hora</span>
                <input type="datetime-local" name="realizada_em" className="campo" defaultValue={agora} max={agora} required />
              </label>
              <label className="sm:col-span-2">
                <span className="rotulo">Observação (opcional)</span>
                <input name="observacao" className="campo" />
              </label>
            </div>
            <h2 className="font-bold">Residentes</h2>
            <p className="text-sm text-slate-500">Deixe em branco quem não estava na atividade.</p>
            <ul className="divide-y divide-slate-100">
              {(residentes ?? []).map((r) => (
                <li key={r.id} className="grid gap-2 py-2 sm:grid-cols-[1fr_9rem_8rem_1fr] sm:items-center">
                  <input type="hidden" name="residente_id" value={r.id} />
                  <span className="font-medium">
                    {r.nome}
                    {r.quarto && <span className="text-sm font-normal text-slate-500"> · {r.quarto}</span>}
                  </span>
                  <select name={`p_${r.id}`} className="campo" aria-label={`Participação de ${r.nome}`} defaultValue="">
                    <option value="">Não estava</option>
                    <option value="sim">Participou</option>
                    <option value="nao">Não quis</option>
                  </select>
                  <select name={`e_${r.id}`} className="campo" aria-label={`Engajamento de ${r.nome}`} defaultValue="">
                    <option value="">Engajamento</option>
                    {ENGAJAMENTO.map(([v, t]) => (
                      <option key={v} value={v}>{t}</option>
                    ))}
                  </select>
                  <input name={`m_${r.id}`} className="campo" placeholder="Motivo da recusa ou observação" aria-label={`Observação de ${r.nome}`} />
                </li>
              ))}
            </ul>
            <div className="sticky bottom-3">
              <button className="botao w-full shadow-lg">Salvar atividade</button>
            </div>
          </form>
        ) : (
          <Link href="/cuidados/atividades?nova=1" className="botao inline-flex">
            Nova atividade
          </Link>
        )}

        <h2 className="pt-2 text-lg font-bold">Últimos 30 dias</h2>
        {lista.length === 0 && <p className="cartao text-slate-600">Nenhuma atividade registrada.</p>}
        {lista.map((a) => {
          const foram = a.participacoes.filter((p) => p.participou);
          const recusas = a.participacoes.filter((p) => !p.participou);
          return (
            <article key={a.id} className="cartao space-y-1 text-sm">
              <p className="text-base font-bold">
                {a.titulo} <span className="font-normal text-slate-500">· {TIPOS_ATIVIDADE.find(([t]) => t === a.tipo)?.[1]} · {quando(a.realizada_em)}</span>
              </p>
              <p>
                <span className="text-slate-500">Participaram ({foram.length}):</span>{" "}
                {foram.map((p) => `${p.residente?.nome}${p.engajamento ? ` (${ENGAJAMENTO.find(([e]) => e === p.engajamento)?.[1].toLowerCase()})` : ""}`).join(", ") || "ninguém"}
              </p>
              {recusas.length > 0 && (
                <p>
                  <span className="text-slate-500">Não quiseram:</span> {recusas.map((p) => `${p.residente?.nome}${p.motivo ? ` (${p.motivo})` : ""}`).join(", ")}
                </p>
              )}
              {a.observacao && <p className="text-slate-600">{a.observacao}</p>}
              <p className="text-xs text-slate-500">Registrado por {a.autor?.nome}</p>
            </article>
          );
        })}
      </main>
    </Moldura>
  );
}
