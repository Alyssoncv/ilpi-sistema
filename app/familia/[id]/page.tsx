import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import FormMensagem from "@/components/familia/FormMensagem";
import Moldura from "@/components/Moldura";
import { limitesMes } from "@/lib/cuidados";
import { contatosFamilia, textoIntercorrencia, textoResumo, TIPOS_MENSAGEM } from "@/lib/familia";
import { mesAnterior, nomeMes } from "@/lib/indicadores";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { diaLocal, FUSO } from "@/lib/tarefas";
import { VACINAS } from "@/lib/vacinas";

const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" });
const diaSP = (iso: string) => diaLocal(new Date(iso));

/** Mensagens prontas para a família de um residente: resumo do mês, ocorrência de saúde e mensagem livre. */
export default async function FamiliaResidente({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ mes?: string; reg?: string; aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil();
  if (!podeEditarFicha(perfil)) redirect("/");
  const { id } = await params;
  const sp = await searchParams;
  const hoje = diaLocal(new Date());
  const mes = /^\d{4}-\d{2}$/.test(sp.mes ?? "") && (sp.mes as string) <= hoje.slice(0, 7) ? (sp.mes as string) : mesAnterior(hoje).slice(0, 7);
  const lim = limitesMes(mes);
  const desde7 = new Date(Date.now() - 7 * 86400000).toISOString();
  const sb = await supabaseServidor();
  const [{ data: r }, { data: fams }, { data: inst }, { data: part }, { data: alim }, { data: agua }, { data: meta }, { data: inter }, { data: vac }, { data: recentes }, { data: hist }] =
    await Promise.all([
      sb.from("residentes").select("id, nome, responsavel_nome, responsavel_telefone").eq("id", id).maybeSingle(),
      sb.from("residentes_familiares").select("nome, parentesco, telefone").eq("residente_id", id).order("ordem"),
      sb.from("config_instituicao").select("nome").maybeSingle(),
      sb.from("atividade_participacoes").select("participou, atividade:atividades!inner(titulo, realizada_em)").eq("residente_id", id).eq("participou", true).gte("atividade.realizada_em", lim.inicio).lt("atividade.realizada_em", lim.fim),
      sb.from("registros_alimentacao").select("aceitacao").eq("residente_id", id).gte("dia", lim.primeiro).lte("dia", lim.ultimo),
      sb.from("registros_hidratacao").select("ml, momento").eq("residente_id", id).gte("momento", lim.inicio).lt("momento", lim.fim),
      sb.from("metas_cuidado").select("meta_agua_ml").eq("residente_id", id).maybeSingle(),
      sb.from("registros_prontuario").select("categoria, ocorrido_em").eq("residente_id", id).eq("tipo", "intercorrencia").is("complementa_id", null).gte("ocorrido_em", lim.inicio).lt("ocorrido_em", lim.fim).order("ocorrido_em"),
      sb.from("vacinas_registros").select("vacina, outra_nome, data").eq("residente_id", id).eq("situacao", "aplicada").gte("data", lim.primeiro).lte("data", lim.ultimo),
      sb.from("registros_prontuario").select("id, categoria, texto, ocorrido_em").eq("residente_id", id).eq("tipo", "intercorrencia").is("complementa_id", null).gte("ocorrido_em", desde7).order("ocorrido_em", { ascending: false }),
      sb.from("familia_mensagens").select("tipo, destinatario, em, autor:perfis!familia_mensagens_enviado_por_fkey(nome)").eq("residente_id", id).order("em", { ascending: false }).limit(10),
    ]);
  if (!r) notFound();
  const contatos = contatosFamilia(r, fams ?? []);
  const nomeInst = inst?.nome ?? "ILPI";
  const aceit = (alim ?? []).map((a) => a.aceitacao as number);
  const porDia = new Map<string, number>();
  for (const a of (agua ?? []) as { ml: number; momento: string }[]) porDia.set(diaSP(a.momento), (porDia.get(diaSP(a.momento)) ?? 0) + a.ml);
  const resumo = textoResumo({
    instituicao: nomeInst,
    residente: r.nome,
    destinatario: null,
    mesNome: nomeMes(`${mes}-01`).replace(/ de \d{4}$/, ""),
    atividades: ((part ?? []) as unknown as { atividade: { titulo: string } }[]).map((p) => p.atividade.titulo),
    aceitacaoMedia: aceit.length ? Math.round(aceit.reduce((a, b) => a + b, 0) / aceit.length) : null,
    aguaMediaMl: porDia.size ? Math.round([...porDia.values()].reduce((a, b) => a + b, 0) / porDia.size) : null,
    metaAguaMl: meta?.meta_agua_ml ?? 1500,
    intercorrencias: ((inter ?? []) as { categoria: string | null; ocorrido_em: string }[]).map((i) => ({ categoria: i.categoria ?? "Intercorrência", dia: diaSP(i.ocorrido_em) })),
    vacinas: ((vac ?? []) as { vacina: string; outra_nome: string | null; data: string }[]).map((v) => ({ nome: v.vacina === "outra" ? (v.outra_nome ?? "Vacina") : (VACINAS.find((x) => x.id === v.vacina)?.nome ?? v.vacina), dia: v.data })),
  });
  const lista = (recentes ?? []) as { id: string; categoria: string | null; texto: string; ocorrido_em: string }[];
  const escolhida = lista.find((x) => x.id === sp.reg) ?? lista[0] ?? null;
  const meses = [hoje.slice(0, 7), mesAnterior(hoje).slice(0, 7), mesAnterior(mesAnterior(hoje)).slice(0, 7)];

  return (
    <Moldura perfil={perfil} atual="/familia">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href="/familia" className="text-sm font-semibold text-teal-800">
          ← Família
        </Link>
        <h1 className="text-2xl font-bold">Família de {r.nome}</h1>
        <p className="text-slate-600">Confira e ajuste o texto. O botão abre o WhatsApp deste celular com a mensagem pronta; é só tocar em enviar.</p>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        {escolhida && (
          <FormMensagem
            key={escolhida.id}
            titulo="Avisar uma ocorrência de saúde"
            ajuda={
              lista.length > 1
                ? `Ocorrências dos últimos 7 dias: ${lista.map((x) => `${x.categoria ?? "Intercorrência"} (${quando(x.ocorrido_em)})`).join(" · ")}`
                : undefined
            }
            tipo="intercorrencia"
            residenteId={r.id}
            registroId={escolhida.id}
            contatos={contatos}
            texto={textoIntercorrencia({
              instituicao: nomeInst,
              residente: r.nome,
              destinatario: null,
              categoria: escolhida.categoria ?? "uma intercorrência",
              quando: diaSP(escolhida.ocorrido_em) === hoje ? `hoje às ${quando(escolhida.ocorrido_em).slice(-5)}` : `em ${quando(escolhida.ocorrido_em).replace(", ", " às ")}`,
              texto: "",
            })}
          />
        )}
        {lista.length > 1 && (
          <p className="-mt-2 flex flex-wrap gap-2 text-sm">
            Trocar a ocorrência:
            {lista.map((x) => (
              <Link key={x.id} href={`/familia/${r.id}?reg=${x.id}&mes=${mes}`} className={`underline ${x.id === escolhida?.id ? "font-bold" : ""}`}>
                {x.categoria ?? "Intercorrência"} {quando(x.ocorrido_em)}
              </Link>
            ))}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold">Resumo de:</span>
          {meses.map((m) => (
            <Link key={m} href={`/familia/${r.id}?mes=${m}`} className={m === mes ? "botao-secundario !min-h-9" : "underline"}>
              {nomeMes(`${m}-01`)}
            </Link>
          ))}
        </div>
        <FormMensagem key={mes} titulo={`Resumo de ${nomeMes(`${mes}-01`)}`} ajuda="Montado com as atividades, refeições, água, vacinas e ocorrências registradas no mês." tipo="resumo" residenteId={r.id} contatos={contatos} texto={resumo} />

        <FormMensagem titulo="Mensagem livre" tipo="livre" residenteId={r.id} contatos={contatos} texto={`Olá! Aqui é do ${nomeInst}.\n`} />

        <section className="cartao space-y-2">
          <h2 className="text-lg font-bold">Últimas mensagens</h2>
          {(hist ?? []).length === 0 && <p className="text-sm text-slate-600">Nenhuma ainda.</p>}
          <ul className="space-y-1 text-sm">
            {((hist ?? []) as unknown as { tipo: keyof typeof TIPOS_MENSAGEM; destinatario: string | null; em: string; autor: { nome: string } | null }[]).map((m, i) => (
              <li key={i}>
                {quando(m.em)} · {TIPOS_MENSAGEM[m.tipo]} para {m.destinatario ?? "família"} <span className="text-slate-500">(por {m.autor?.nome})</span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </Moldura>
  );
}
