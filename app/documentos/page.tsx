import Link from "next/link";
import { redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import NovoDocumento from "@/components/documentos/NovoDocumento";
import Moldura from "@/components/Moldura";
import { COR_SITUACAO, diasAte, NOMES_SITUACAO, nomeTipo, ordenar, situacaoDocumento, TIPOS_DOCUMENTO, type Situacao } from "@/lib/documentos";
import { exigirPerfil } from "@/lib/sessao";
import { podeIndicadores, podeVerDocumentos } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { diaLocal, FUSO } from "@/lib/tarefas";
import { arquivarDocumento, liberarAcesso } from "./acoes";

type Doc = {
  id: string;
  tipo: string;
  nome: string;
  numero: string | null;
  orgao: string | null;
  emitido_em: string | null;
  validade: string | null;
  arquivo: string | null;
  observacao: string | null;
};
type Pessoa = { id: string; nome: string; papel: string; ve_documentos: boolean; sempre: boolean };
type Acesso = { em: string; perfil: { nome: string } | null; documento: { nome: string } | null };

const dataBr = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—");
const PAPEL: Record<string, string> = { admin: "Administrador", supervisor: "Supervisor", colaborador: "Equipe" };

/** Documentos da ILPI com validade. Só vê quem a RT liberou. */
export default async function Documentos({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string; renovar?: string; novo?: string }> }) {
  const perfil = await exigirPerfil();
  if (!podeVerDocumentos(perfil)) redirect("/");
  const pode = podeIndicadores(perfil);
  const sp = await searchParams;
  const hoje = diaLocal(new Date());
  const sb = await supabaseServidor();
  const [{ data }, { data: equipe }, { data: acessos }] = await Promise.all([
    sb.from("documentos").select("id, tipo, nome, numero, orgao, emitido_em, validade, arquivo, observacao").eq("ativo", true),
    pode ? sb.rpc("equipe_documentos") : Promise.resolve({ data: [] }),
    pode
      ? sb.from("documentos_acessos").select("em, perfil:perfis(nome), documento:documentos(nome)").order("em", { ascending: false }).limit(15)
      : Promise.resolve({ data: [] }),
  ]);
  const docs = ordenar((data ?? []) as Doc[]);
  const sit = (d: Doc) => situacaoDocumento(d.validade, hoje);
  const conta = (s: Situacao) => docs.filter((d) => sit(d) === s).length;
  const faltam = TIPOS_DOCUMENTO.filter((t) => t.obrigatorio && !docs.some((d) => d.tipo === t.id));
  const renovar = sp.renovar ? (docs.find((d) => d.id === sp.renovar) ?? null) : null;
  const mostrarForm = pode && (renovar || sp.novo === "1");

  return (
    <Moldura perfil={perfil} atual="/documentos">
      <main className="mx-auto max-w-5xl space-y-4 p-4 pb-16">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Documentos da ILPI</h1>
            <p className="text-slate-600">Alvarás, licenças, contratos e laudos com validade. Aviso no celular 30 dias antes de vencer.</p>
          </div>
          {pode && !mostrarForm && (
            <Link href="/documentos?novo=1" className="botao">
              Novo documento
            </Link>
          )}
        </div>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(["vencido", "vencendo", "em_dia", "sem_validade"] as Situacao[]).map((s) => (
            <div key={s} className="cartao">
              <p className="text-sm text-slate-600">{NOMES_SITUACAO[s]}</p>
              <p className={`text-2xl font-bold ${s === "vencido" && conta(s) ? "text-rose-700" : s === "vencendo" && conta(s) ? "text-amber-700" : ""}`}>{conta(s)}</p>
            </div>
          ))}
        </section>

        {mostrarForm && <NovoDocumento key={renovar?.id ?? "novo"} renovar={renovar} hoje={hoje} />}

        {pode && faltam.length > 0 && (
          <section className="cartao space-y-2">
            <h2 className="font-bold">Ainda não cadastrados ({faltam.length})</h2>
            <p className="text-sm text-slate-600">Documentos que a fiscalização costuma pedir. Se algum não se aplica à casa, ignore.</p>
            <ul className="flex flex-wrap gap-2 text-sm">
              {faltam.map((t) => (
                <li key={t.id} className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">{t.nome}</li>
              ))}
            </ul>
          </section>
        )}

        <section className="space-y-2">
          {docs.length === 0 && <p className="cartao text-slate-600">Nenhum documento cadastrado.</p>}
          {docs.map((d) => {
            const s = sit(d);
            const dias = d.validade ? diasAte(d.validade, hoje) : null;
            return (
              <article key={d.id} className="cartao flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold">{d.nome}</p>
                  <p className="text-xs text-slate-500">
                    {nomeTipo(d.tipo)}
                    {d.numero && ` · nº ${d.numero}`}
                    {d.orgao && ` · ${d.orgao}`}
                    {d.emitido_em && ` · emitido em ${dataBr(d.emitido_em)}`}
                  </p>
                  {d.observacao && <p className="text-xs text-slate-600">{d.observacao}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${COR_SITUACAO[s]}`}>
                    {d.validade ? `${s === "vencido" ? "Venceu" : "Vale até"} ${dataBr(d.validade)}` : "Sem validade"}
                    {dias !== null && dias >= 0 && dias <= 30 && ` (${dias} dias)`}
                  </span>
                  {d.arquivo ? (
                    <a href={`/documentos/${d.id}/arquivo`} target="_blank" rel="noopener" className="botao-secundario">
                      Abrir
                    </a>
                  ) : (
                    <span className="text-xs text-slate-500">sem arquivo</span>
                  )}
                  {pode && (
                    <>
                      <Link href={`/documentos?renovar=${d.id}`} className="botao-secundario">
                        Renovar
                      </Link>
                      <form action={arquivarDocumento}>
                        <input type="hidden" name="id" value={d.id} />
                        <button className="text-sm font-semibold text-slate-500 underline">Arquivar</button>
                      </form>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </section>

        {pode && (
          <section id="acesso" className="cartao space-y-3">
            <div>
              <h2 className="text-lg font-bold">Quem pode ver os documentos</h2>
              <p className="text-sm text-slate-600">O administrador e a enfermeira RT sempre veem. Os demais só depois de liberados aqui.</p>
            </div>
            <ul className="divide-y divide-slate-100">
              {((equipe ?? []) as Pessoa[]).map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                  <span>
                    {p.nome} <span className="text-xs text-slate-500">{PAPEL[p.papel] ?? p.papel}</span>
                  </span>
                  {p.sempre ? (
                    <span className="text-xs text-slate-500">sempre vê</span>
                  ) : (
                    <form action={liberarAcesso}>
                      <input type="hidden" name="perfil_id" value={p.id} />
                      <input type="hidden" name="liberar" value={p.ve_documentos ? "nao" : "sim"} />
                      <button className={p.ve_documentos ? "botao-secundario" : "text-sm font-semibold text-teal-800 underline"}>
                        {p.ve_documentos ? "Liberado · tirar" : "Liberar"}
                      </button>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold">Últimos arquivos abertos</summary>
              <ul className="mt-2 space-y-1 text-xs text-slate-600">
                {((acessos ?? []) as unknown as Acesso[]).map((a, i) => (
                  <li key={i}>
                    {new Date(a.em).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" })} · {a.perfil?.nome} abriu {a.documento?.nome}
                  </li>
                ))}
                {(acessos ?? []).length === 0 && <li>Nenhum ainda.</li>}
              </ul>
            </details>
          </section>
        )}
      </main>
    </Moldura>
  );
}
