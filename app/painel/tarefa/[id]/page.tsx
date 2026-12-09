import Link from "next/link";
import { notFound } from "next/navigation";
import Cabecalho from "@/components/Cabecalho";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { dataHoraLocal, diaLocal, horaLocal } from "@/lib/tarefas";
import { NOMES_FOTO, NOMES_STATUS } from "@/lib/tipos";
import { conferir } from "../../acoes";

interface Execucao {
  id: string;
  resultado: "realizada" | "nao_realizada";
  observacao: string | null;
  executado_em: string;
  registrado_em: string;
  autor: { nome: string } | null;
  evidencias: { caminho: string; tipo: string }[];
}

export default async function DetalheTarefa({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erro?: string }>;
}) {
  const perfil = await exigirPerfil(GESTORES);
  const { id } = await params;
  const { erro } = await searchParams;
  const sb = await supabaseServidor();

  const { data: tarefa } = await sb
    .from("tarefas")
    .select("*, area:areas(nome), residente:residentes(nome, quarto)")
    .eq("id", id)
    .maybeSingle();
  if (!tarefa) notFound();

  const [{ data: execBrutas }, { data: confs }] = await Promise.all([
    sb
      .from("execucoes")
      .select(
        "id, resultado, observacao, executado_em, registrado_em, autor:perfis!execucoes_executado_por_fkey(nome), evidencias(caminho, tipo)",
      )
      .eq("tarefa_id", id)
      .order("registrado_em", { ascending: false }),
    sb
      .from("conferencias")
      .select("id, decisao, comentario, criado_em, autor:perfis!conferencias_conferido_por_fkey(nome)")
      .eq("tarefa_id", id)
      .order("criado_em", { ascending: false }),
  ]);
  const execucoes = (execBrutas ?? []) as unknown as Execucao[];

  // Links temporários (1 hora) para ver as fotos do bucket privado.
  const caminhos = execucoes.flatMap((e) => e.evidencias.map((v) => v.caminho));
  const urls = new Map<string, string>();
  if (caminhos.length) {
    const { data } = await sb.storage.from("evidencias").createSignedUrls(caminhos, 3600);
    for (const u of data ?? []) if (u.path && u.signedUrl) urls.set(u.path, u.signedUrl);
  }
  const podeConferir = tarefa.status === "realizada" || tarefa.status === "nao_realizada";
  const voltar = `/painel?dia=${diaLocal(new Date(tarefa.prazo))}`;

  return (
    <>
      <Cabecalho perfil={perfil} atual="/painel" />
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href={voltar} className="text-sm font-semibold text-teal-800">
          ← Voltar ao painel
        </Link>
        <div className="cartao space-y-1">
          <h1 className="text-xl font-bold">{tarefa.titulo}</h1>
          <p className="text-slate-600">
            {[tarefa.area?.nome, tarefa.residente?.nome, tarefa.local].filter(Boolean).join(" · ")}
          </p>
          <p className="text-sm text-slate-600">
            Prazo {dataHoraLocal(tarefa.prazo)} · {NOMES_FOTO[tarefa.exige_foto as keyof typeof NOMES_FOTO]} ·{" "}
            <strong>{NOMES_STATUS[tarefa.status as keyof typeof NOMES_STATUS]}</strong>
          </p>
          {tarefa.instrucoes && <p className="whitespace-pre-line pt-2 text-slate-700">{tarefa.instrucoes}</p>}
        </div>

        {erro && <p className="rounded-lg bg-rose-50 p-3 text-rose-800">{erro}</p>}

        {execucoes.length === 0 && <p className="cartao text-slate-600">Ainda não registrada pela equipe.</p>}

        {execucoes.map((e, i) => (
          <section key={e.id} className={`cartao space-y-3 ${i > 0 ? "opacity-70" : ""}`}>
            <p className="text-sm text-slate-600">
              {i === 0 ? "Último registro" : "Registro anterior"}: <strong>{e.autor?.nome}</strong>,{" "}
              {e.resultado === "realizada" ? "feita" : "não realizada"} às {dataHoraLocal(e.executado_em)}
              {Math.abs(new Date(e.registrado_em).getTime() - new Date(e.executado_em).getTime()) > 10 * 60_000 &&
                ` (enviado às ${horaLocal(e.registrado_em)}, sem internet no momento)`}
            </p>
            {e.observacao && <p className="rounded-lg bg-slate-50 p-3">{e.observacao}</p>}
            {e.evidencias.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {e.evidencias.map((v) => (
                  <figure key={v.caminho}>
                    {urls.get(v.caminho) ? (
                      <a href={urls.get(v.caminho)} target="_blank" rel="noreferrer">
                        <img src={urls.get(v.caminho)} alt={`Foto ${v.tipo}`} className="w-full rounded-lg" />
                      </a>
                    ) : (
                      <p className="rounded-lg bg-slate-100 p-6 text-center text-sm text-slate-500">Foto indisponível</p>
                    )}
                    {v.tipo !== "unica" && <figcaption className="text-sm text-slate-600">{v.tipo}</figcaption>}
                  </figure>
                ))}
              </div>
            )}
          </section>
        ))}

        {podeConferir && (
          <form action={conferir} className="cartao space-y-3">
            <input type="hidden" name="tarefa_id" value={id} />
            <input type="hidden" name="voltar" value={voltar} />
            <label className="block">
              <span className="rotulo">Comentário (obrigatório para devolver)</span>
              <textarea name="comentario" className="campo min-h-20" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button name="decisao" value="aprovada" className="botao">
                Aprovar
              </button>
              <button name="decisao" value="devolvida" className="botao-perigo">
                Devolver para refazer
              </button>
            </div>
          </form>
        )}

        {(confs ?? []).length > 0 && (
          <section className="space-y-2">
            <h2 className="font-bold">Conferências</h2>
            {(confs as unknown as { id: string; decisao: string; comentario: string | null; criado_em: string; autor: { nome: string } | null }[]).map((c) => (
              <p key={c.id} className="text-sm text-slate-700">
                {dataHoraLocal(c.criado_em)}: {c.decisao === "aprovada" ? "aprovada" : "devolvida"} por {c.autor?.nome}
                {c.comentario && ` (${c.comentario})`}
              </p>
            ))}
          </section>
        )}
      </main>
    </>
  );
}
