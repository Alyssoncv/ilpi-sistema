import Link from "next/link";
import { notFound } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import FormReceita from "@/components/receitas/FormReceita";
import ItemPrescricao, { CAMPOS_PRESCRICAO, type Prescricao } from "@/components/receitas/ItemPrescricao";
import { exigirMedicacao } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";

interface Receita {
  id: string;
  medico: string | null;
  crm: string | null;
  data_receita: string | null;
  consulta_id: string | null;
  arquivos: string[];
  observacoes: string | null;
  criado_em: string;
}

export default async function ReceitasDoResidente({
  params,
  searchParams,
}: {
  params: Promise<{ residente: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string; consulta?: string; nova?: string }>;
}) {
  const { perfil, acesso } = await exigirMedicacao();
  const { residente: id } = await params;
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: residente }, { data: presc }, { data: rec }] = await Promise.all([
    sb.from("residentes").select("id, nome, quarto, alergias").eq("id", id).maybeSingle(),
    sb.from("prescricoes").select(CAMPOS_PRESCRICAO).eq("residente_id", id).order("criado_em", { ascending: false }),
    sb.from("receitas").select("*").eq("residente_id", id).order("criado_em", { ascending: false }),
  ]);
  if (!residente) notFound();
  const lista = (presc ?? []) as unknown as Prescricao[];
  const receitas = (rec ?? []) as Receita[];
  const caminhos = receitas.flatMap((r) => r.arquivos);
  const { data: links } = caminhos.length
    ? await sb.storage.from("documentos").createSignedUrls(caminhos, 3600)
    : { data: [] as { path: string | null; signedUrl: string }[] };
  const url = new Map((links ?? []).map((l) => [l.path, l.signedUrl ?? undefined]));
  const voltar = `/receitas/${id}`;
  const porStatus = (s: Prescricao["status"][]) => lista.filter((p) => s.includes(p.status));
  const novaAberta = !!sp.consulta || sp.nova === "1";

  return (
    <Moldura perfil={perfil} atual="/receitas">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <Link href="/receitas" className="text-sm font-semibold text-teal-800">
          ← Receitas
        </Link>
        <header>
          <h1 className="text-2xl font-bold">{residente.nome}</h1>
          {residente.quarto && <p className="text-slate-600">Quarto {residente.quarto}</p>}
          <p className={`mt-1 font-semibold ${residente.alergias ? "text-rose-700" : "text-slate-500"}`}>
            {residente.alergias ? `Alergias: ${residente.alergias}` : "Nenhuma alergia cadastrada"}
          </p>
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        {acesso.cadastrar && (
          <details open={novaAberta} className="cartao">
            <summary className="cursor-pointer font-semibold">Cadastrar nova receita</summary>
            <div className="mt-4">
              <FormReceita residenteId={id} consultaId={sp.consulta} />
            </div>
          </details>
        )}

        {[
          { titulo: "Aguardando aprovação", itens: porStatus(["aguardando"]) },
          { titulo: "Em uso", itens: porStatus(["ativa"]) },
        ].map(
          (g) =>
            g.itens.length > 0 && (
              <section key={g.titulo} className="space-y-2">
                <h2 className="text-lg font-bold">
                  {g.titulo} ({g.itens.length})
                </h2>
                {g.itens.map((p) => (
                  <ItemPrescricao key={p.id} p={p} podeAprovar={acesso.aprovar} podeSuspender={acesso.cadastrar} voltar={voltar} />
                ))}
              </section>
            ),
        )}
        {lista.length === 0 && <p className="cartao text-slate-600">Nenhum remédio cadastrado.</p>}

        {receitas.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-lg font-bold">Receitas ({receitas.length})</h2>
            {receitas.map((r) => (
              <div key={r.id} className="cartao space-y-1 text-sm">
                <p className="font-semibold">
                  {r.data_receita ? r.data_receita.split("-").reverse().join("/") : "Sem data"}
                  {r.medico && ` · ${r.medico}`}
                  {r.crm && ` (CRM ${r.crm})`}
                </p>
                {r.observacoes && <p className="text-slate-600">{r.observacoes}</p>}
                {r.consulta_id && (
                  <Link href={`/consultas/${r.consulta_id}`} className="text-teal-800 underline">
                    Ver consulta
                  </Link>
                )}
                <div className="flex flex-wrap gap-3">
                  {r.arquivos.map((a, i) =>
                    url.get(a) ? (
                      <a key={a} href={url.get(a)} target="_blank" rel="noreferrer" className="text-teal-800 underline">
                        Arquivo {i + 1}
                      </a>
                    ) : null,
                  )}
                  {r.arquivos.length === 0 && <span className="text-slate-500">Sem foto</span>}
                </div>
              </div>
            ))}
          </section>
        )}

        {porStatus(["suspensa", "recusada"]).length > 0 && (
          <details>
            <summary className="cursor-pointer font-semibold">Histórico: suspensos e recusados ({porStatus(["suspensa", "recusada"]).length})</summary>
            <div className="mt-2 space-y-2">
              {porStatus(["suspensa", "recusada"]).map((p) => (
                <ItemPrescricao key={p.id} p={p} podeAprovar={false} podeSuspender={false} voltar={voltar} />
              ))}
            </div>
          </details>
        )}
      </main>
    </Moldura>
  );
}
