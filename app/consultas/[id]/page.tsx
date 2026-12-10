import Link from "next/link";
import { notFound } from "next/navigation";
import Avisos from "@/components/Avisos";
import EnviarAnexo from "@/components/EnviarAnexo";
import FormConsulta, { type Consulta } from "@/components/FormConsulta";
import Moldura from "@/components/Moldura";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { dataHoraLocal } from "@/lib/tarefas";
import { NOMES_STATUS } from "@/lib/tipos";

export default async function DetalheConsulta({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil(GESTORES);
  const { id } = await params;
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: c }, { data: anexos }, { data: tarefas }, { data: residentes }, { data: pessoas }] = await Promise.all([
    sb.from("consultas").select("*, residente:residentes(nome)").eq("id", id).maybeSingle(),
    sb.from("consulta_anexos").select("id, caminho, descricao, criado_em").eq("consulta_id", id).order("criado_em"),
    sb.from("tarefas").select("id, titulo, prazo, status").eq("consulta_id", id).order("prazo"),
    sb.from("residentes").select("id, nome").eq("ativo", true).order("nome"),
    sb.from("perfis").select("id, nome").eq("ativo", true).order("nome"),
  ]);
  if (!c) notFound();
  const urls = new Map<string, string>();
  if (anexos?.length) {
    const { data } = await sb.storage.from("documentos").createSignedUrls(anexos.map((a) => a.caminho), 3600);
    for (const u of data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  }

  return (
    <Moldura perfil={perfil} atual="/consultas">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href="/consultas" className="text-sm font-semibold text-teal-800">
          ← Consultas e exames
        </Link>
        <h1 className="text-xl font-bold">
          {c.residente?.nome}: {c.descricao}
        </h1>
        <Avisos {...sp} />
        <div className="cartao">
          <FormConsulta c={c as Consulta} residentes={residentes ?? []} pessoas={pessoas ?? []} />
        </div>

        <section className="cartao space-y-3">
          <h2 className="font-bold">Documentos (pedido, receita, resultado)</h2>
          {(anexos ?? []).map((a) => (
            <p key={a.id} className="text-sm">
              <a href={urls.get(a.caminho)} target="_blank" rel="noreferrer" className="font-medium text-teal-800 underline">
                {a.descricao || "Documento"}
              </a>{" "}
              <span className="text-slate-500">· {dataHoraLocal(a.criado_em)}</span>
            </p>
          ))}
          <EnviarAnexo consultaId={id} />
          <Link
            href={`/receitas/${c.residente_id}?consulta=${id}`}
            className="botao-secundario w-full"
          >
            Cadastrar receita desta consulta (vai para a medicação)
          </Link>
        </section>

        {(tarefas ?? []).length > 0 && (
          <section className="cartao space-y-2">
            <h2 className="font-bold">Tarefas criadas para a equipe</h2>
            {(tarefas ?? []).map((t) => (
              <p key={t.id} className="text-sm">
                <Link href={`/painel/tarefa/${t.id}`} className="text-teal-800 underline">
                  {t.titulo}
                </Link>{" "}
                · {dataHoraLocal(t.prazo)} · {NOMES_STATUS[t.status as keyof typeof NOMES_STATUS]}
              </p>
            ))}
          </section>
        )}
      </main>
    </Moldura>
  );
}
