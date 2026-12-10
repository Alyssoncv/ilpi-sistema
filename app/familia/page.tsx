import Link from "next/link";
import { redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { contatosFamilia, textoAviso } from "@/lib/familia";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { FUSO } from "@/lib/tarefas";

/** Família pelo WhatsApp: escolher o residente ou mandar um aviso para todas as famílias. */
export default async function Familia({ searchParams }: { searchParams: Promise<{ aviso_geral?: string; aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil();
  if (!podeEditarFicha(perfil)) redirect("/");
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: rs }, { data: fams }, { data: ultimas }, { data: inst }] = await Promise.all([
    sb.from("residentes").select("id, nome, quarto, responsavel_nome, responsavel_telefone").eq("ativo", true).order("nome"),
    sb.from("residentes_familiares").select("residente_id, nome, parentesco, telefone").order("ordem"),
    sb.from("familia_mensagens").select("residente_id, em").order("em", { ascending: false }).limit(500),
    sb.from("config_instituicao").select("nome").maybeSingle(),
  ]);
  const ultima = new Map<string, string>();
  for (const m of ultimas ?? []) if (m.residente_id && !ultima.has(m.residente_id)) ultima.set(m.residente_id, m.em);
  const lista = (rs ?? []).map((r) => ({ ...r, contatos: contatosFamilia(r, (fams ?? []).filter((f) => f.residente_id === r.id)) }));
  const aviso = (sp.aviso_geral ?? "").trim();
  const nomeInst = inst?.nome ?? "ILPI";

  return (
    <Moldura perfil={perfil} atual="/familia">
      <main className="mx-auto max-w-4xl space-y-4 p-4 pb-16">
        <div>
          <h1 className="text-2xl font-bold">Família</h1>
          <p className="text-slate-600">Mensagens prontas que abrem no WhatsApp deste celular. A família não precisa de login e não há custo.</p>
        </div>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <form method="get" className="cartao space-y-2">
          <h2 className="text-lg font-bold">Aviso para todas as famílias</h2>
          <p className="text-sm text-slate-600">Ex.: campanha de vacinação, festa junina, mudança no horário de visitas. Depois toque em cada contato para enviar.</p>
          <textarea name="aviso_geral" rows={3} className="campo" defaultValue={aviso} placeholder="Escreva o aviso" required />
          <button className="botao-secundario">Preparar mensagens</button>
        </form>

        {aviso && (
          <section className="cartao space-y-2">
            <h2 className="font-bold">Enviar o aviso</h2>
            <ul className="divide-y divide-slate-100">
              {lista.flatMap((r) =>
                r.contatos.slice(0, 1).map((c) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                    <span>
                      {c.nome} <span className="text-slate-500">· família de {r.nome}</span>
                    </span>
                    <form action="/familia/enviar" method="get" target="_blank">
                      <input type="hidden" name="tipo" value="aviso" />
                      <input type="hidden" name="r" value={r.id} />
                      <input type="hidden" name="para" value={`${c.telefone}|${c.nome}`} />
                      <input type="hidden" name="texto" value={textoAviso({ instituicao: nomeInst, destinatario: c.nome, aviso })} />
                      <button className="botao-secundario !min-h-9">WhatsApp</button>
                    </form>
                  </li>
                )),
              )}
            </ul>
            <p className="text-xs text-slate-500">Vai para o primeiro contato de cada residente. Sem telefone: {lista.filter((r) => !r.contatos.length).length}.</p>
          </section>
        )}

        <section className="space-y-2">
          <h2 className="text-lg font-bold">Por residente</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {lista.map((r) => (
              <Link key={r.id} href={`/familia/${r.id}`} className="cartao flex items-center justify-between gap-2 hover:border-teal-600">
                <span>
                  <span className="font-bold">{r.nome}</span>
                  <span className="block text-xs text-slate-500">
                    {r.contatos.length ? r.contatos.map((c) => c.nome).join(", ") : "sem telefone da família"}
                  </span>
                </span>
                <span className="text-right text-xs text-slate-500">
                  {ultima.has(r.id) ? `última msg ${new Date(ultima.get(r.id)!).toLocaleDateString("pt-BR", { timeZone: FUSO })}` : "nenhuma msg"}
                </span>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </Moldura>
  );
}
