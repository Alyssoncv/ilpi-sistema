import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import BotaoImprimir from "@/components/BotaoImprimir";
import { exigirPerfil } from "@/lib/sessao";
import { veProntuario } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { FUSO } from "@/lib/tarefas";

/** Receituário ou pedido de exames em folha A4, para imprimir ou salvar em PDF pelo navegador. */
export default async function DocumentoNutricao({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string }>;
}) {
  const perfil = await exigirPerfil();
  if (!veProntuario(perfil)) redirect("/");
  const { id } = await params;
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const { data: doc } = await sb
    .from("nutricao_documentos")
    .select("id, tipo, texto, criado_em, receita_id, registrado_por, residente:residentes(id, nome, data_nascimento, quarto)")
    .eq("id", id)
    .maybeSingle();
  if (!doc) notFound();
  const [{ data: inst }, { data: autor }, { data: suplementos }] = await Promise.all([
    sb.from("config_instituicao").select("*").maybeSingle(),
    sb.from("perfis").select("nome, registro_profissional, nutricionista").eq("id", doc.registrado_por).maybeSingle(),
    doc.receita_id
      ? sb.from("prescricoes").select("medicamento, apresentacao, dose, horarios, fim, instrucoes").eq("receita_id", doc.receita_id)
      : Promise.resolve({ data: [] as { medicamento: string; apresentacao: string | null; dose: string; horarios: string[]; fim: string | null; instrucoes: string | null }[] }),
  ]);
  const residente = doc.residente as unknown as { id: string; nome: string; data_nascimento: string | null; quarto: string | null } | null;
  const data = new Intl.DateTimeFormat("pt-BR", { timeZone: FUSO, day: "2-digit", month: "long", year: "numeric" }).format(new Date(doc.criado_em));
  const dataBr = (d: string) => d.split("-").reverse().join("/");

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 print:max-w-none print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/nutricao/${residente?.id ?? ""}`} className="text-sm font-semibold text-teal-800">
          ← Voltar
        </Link>
        <BotaoImprimir />
      </div>
      <div className="print:hidden">
        <Avisos aviso={sp.aviso} />
      </div>

      <article className="space-y-6 rounded-2xl border border-slate-200 bg-white p-8 text-slate-900 print:rounded-none print:border-0 print:p-0">
        <header className="border-b border-slate-300 pb-3 text-center">
          <p className="text-xl font-bold uppercase">{inst?.nome ?? "ILPI"}</p>
          <p className="text-sm text-slate-600">
            {[inst?.endereco, inst?.telefone, inst?.cnpj && `CNPJ ${inst.cnpj}`].filter(Boolean).join(" · ")}
          </p>
        </header>
        <h1 className="text-center text-lg font-bold uppercase">{doc.tipo === "receituario" ? "Receituário nutricional" : "Pedido de exames"}</h1>
        <p>
          <span className="font-semibold">Residente:</span> {residente?.nome}
          {residente?.data_nascimento && ` · Nascimento: ${dataBr(residente.data_nascimento)}`}
          {residente?.quarto && ` · Quarto ${residente.quarto}`}
        </p>

        {doc.tipo === "pedido_exame" ? (
          <div className="space-y-1">
            <p className="font-semibold">Solicito:</p>
            <ul className="list-disc pl-6">
              {doc.texto
                .split("\n")
                .map((l: string) => l.trim())
                .filter(Boolean)
                .map((l: string, i: number) => (
                  <li key={i}>{l}</li>
                ))}
            </ul>
          </div>
        ) : (
          <>
            {(suplementos ?? []).length > 0 && (
              <ol className="list-decimal space-y-2 pl-6">
                {(suplementos ?? []).map((s, i) => (
                  <li key={i}>
                    <span className="font-semibold">
                      {s.medicamento}
                      {s.apresentacao && ` (${s.apresentacao})`}
                    </span>
                    <br />
                    {s.dose}, às {(s.horarios as string[]).map((h) => h.slice(0, 5)).join(", ")}
                    {s.fim ? `, até ${dataBr(s.fim)}` : ", uso contínuo"}.{s.instrucoes && ` ${s.instrucoes}`}
                  </li>
                ))}
              </ol>
            )}
            {doc.texto && (
              <div>
                <p className="font-semibold">Orientações:</p>
                <p className="whitespace-pre-line">{doc.texto}</p>
              </div>
            )}
          </>
        )}

        <footer className="space-y-8 pt-8">
          <p>{data}</p>
          <div className="mx-auto w-72 border-t border-slate-500 pt-1 text-center">
            <p className="font-semibold">{autor?.nome}</p>
            <p className="text-sm">{[autor?.nutricionista && "Nutricionista", autor?.registro_profissional].filter(Boolean).join(" · ")}</p>
          </div>
        </footer>
      </article>
    </main>
  );
}
