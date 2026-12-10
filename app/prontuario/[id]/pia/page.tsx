import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import Avisos from "@/components/Avisos";
import BotaoImprimir from "@/components/BotaoImprimir";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { ADMINISTRA, ANAMNESE, AUXILIO, ESTADO_CIVIL, PAGA_POR, RENDA, textoResposta, type Anamnese, type AtividadeProposta } from "@/lib/admissao";
import { ABVDS, GRAU_ROMANO, textoResposta as textoAbvd, type Grau } from "@/lib/dependencia";
import { NOMES_RISCO, type Risco } from "@/lib/morse";
import { NOMES_RISCO_BRADEN, type RiscoBraden } from "@/lib/braden";
import { NOMES_CLASSIFICACAO, type Classificacao } from "@/lib/nutricao";
import { idade, MOTIVOS_PIA, proximaRevisaoPia } from "@/lib/pia";
import { diaLocal } from "@/lib/tarefas";
import { registrarRevisaoPia } from "../../acoes-ficha";

type Ficha = Record<string, unknown> & { anamnese?: Anamnese; atividades_propostas?: AtividadeProposta[] };

const nomes = (lista: [string, string][], valores: unknown) =>
  (Array.isArray(valores) ? (valores as string[]) : valores ? [String(valores)] : []).map((v) => lista.find(([o]) => o === v)?.[1] ?? v).join(", ");
const dataBr = (d: string | null | undefined) => (d ? String(d).split("-").reverse().join("/") : "");

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid-page">
      <h2 className="mb-1 bg-slate-200 px-2 py-1 text-sm font-bold uppercase tracking-wide text-slate-900 print:bg-slate-200">{titulo}</h2>
      <div className="space-y-1 px-1 text-sm">{children}</div>
    </section>
  );
}
function Campo({ rotulo, valor, largo }: { rotulo: string; valor: ReactNode; largo?: boolean }) {
  const vazio = valor === null || valor === undefined || valor === "";
  return (
    <p className={largo ? "col-span-2" : ""}>
      <span className="font-semibold">{rotulo}:</span> {vazio ? <span className="text-slate-400">não informado</span> : valor}
    </p>
  );
}
const Grade = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-x-4 gap-y-1">{children}</div>;

export default async function Pia({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil();
  const { id } = await params;
  if (!podeEditarFicha(perfil)) redirect(`/prontuario/${id}`);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [
    { data: r },
    { data: fichaBruta },
    { data: familiares },
    { data: dep },
    { data: morse },
    { data: braden },
    { data: man },
    { data: remedios },
    { data: revisoes },
    { data: inst },
  ] = await Promise.all([
    sb.from("residentes").select("*").eq("id", id).maybeSingle(),
    sb.from("residentes_ficha").select("*").eq("residente_id", id).maybeSingle(),
    sb.from("residentes_familiares").select("*").eq("residente_id", id).order("ordem"),
    sb.from("avaliacoes_dependencia").select("*, autor:perfis!avaliacoes_dependencia_registrado_por_fkey(nome, registro_profissional)").eq("residente_id", id).order("avaliado_em", { ascending: false }).order("criado_em", { ascending: false }).limit(1).maybeSingle(),
    sb.from("avaliacoes_morse").select("avaliado_em, pontos, risco").eq("residente_id", id).order("avaliado_em", { ascending: false }).order("criado_em", { ascending: false }).limit(1).maybeSingle(),
    sb.from("avaliacoes_braden").select("avaliado_em, pontos, risco").eq("residente_id", id).order("avaliado_em", { ascending: false }).order("criado_em", { ascending: false }).limit(1).maybeSingle(),
    sb.from("avaliacoes_man").select("avaliado_em, classificacao").eq("residente_id", id).order("avaliado_em", { ascending: false }).limit(1).maybeSingle(),
    sb.from("prescricoes").select("medicamento, apresentacao, dose, horarios, se_necessario").eq("residente_id", id).eq("status", "ativa"),
    sb.from("pia_revisoes").select("*, autor:perfis!pia_revisoes_registrado_por_fkey(nome, registro_profissional)").eq("residente_id", id).order("revisado_em", { ascending: false }).order("criado_em", { ascending: false }),
    sb.from("config_instituicao").select("*").maybeSingle(),
  ]);
  if (!r) notFound();
  const f: Ficha = (fichaBruta as Ficha | null) ?? {};
  const a: Anamnese = f.anamnese ?? {};
  const fams = familiares ?? [];
  const hoje = diaLocal(new Date());
  const revs = (revisoes ?? []) as unknown as { id: string; revisado_em: string; motivo: string; proxima_revisao: string; participantes: string | null; observacao: string | null; autor: { nome: string; registro_profissional: string | null } | null }[];
  const atual = revs[0];
  const vencida = atual && atual.proxima_revisao <= hoje;
  const d = dep as unknown as { avaliado_em: string; grau: number; respostas: Record<string, string>; comprometimento_cognitivo: boolean; cuidados_enfermagem: string | null; dispositivos: string | null; frequencia_decubito: string | null; autor: { nome: string; registro_profissional: string | null } | null } | null;
  const grau = d?.grau ?? r.grau_dependencia;
  const pergunta = (pid: string) => ANAMNESE.flatMap((s) => s.perguntas).find((p) => p.id === pid)!;
  const sim = ANAMNESE.flatMap((s) => s.perguntas).filter((p) => p.tipo === "sn" && a[p.id]?.r === "sim");
  const atividades = f.atividades_propostas ?? [];
  const idadeAnos = idade(r.data_nascimento, hoje);

  return (
    <main className="mx-auto max-w-4xl space-y-4 p-4 print:max-w-none print:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/prontuario/${id}`} className="text-sm font-semibold text-teal-800">
          ← {r.nome}
        </Link>
        <div className="flex gap-2">
          <Link href={`/prontuario/${id}/ficha`} className="botao-secundario">
            Editar ficha
          </Link>
          <BotaoImprimir />
        </div>
      </div>
      <div className="print:hidden">
        <Avisos aviso={sp.aviso} erro={sp.erro} />
      </div>

      <section className={`cartao space-y-3 print:hidden ${vencida || !atual ? "border-rose-300" : ""}`}>
        <h2 className="text-lg font-bold">Revisões do PIA</h2>
        <p className={vencida || !atual ? "font-semibold text-rose-800" : "text-slate-700"}>
          {!atual
            ? "Nenhuma revisão registrada. Depois de conferir o plano com a equipe, registre a elaboração."
            : vencida
              ? `Revisão vencida desde ${dataBr(atual.proxima_revisao)}.`
              : `Última revisão em ${dataBr(atual.revisado_em)}. Próxima até ${dataBr(atual.proxima_revisao)}.`}
        </p>
        <form action={registrarRevisaoPia} className="grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="residente_id" value={id} />
          <label>
            <span className="rotulo">Data</span>
            <input type="date" name="revisado_em" className="campo" defaultValue={hoje} max={hoje} required />
          </label>
          <label className="sm:col-span-2">
            <span className="rotulo">Motivo</span>
            <select name="motivo" className="campo" defaultValue={atual ? "trimestral" : "admissao"}>
              {MOTIVOS_PIA.map(([v, t]) => (
                <option key={v} value={v}>{t}</option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-3">
            <span className="rotulo">Quem participou</span>
            <input name="participantes" className="campo" placeholder="Ex.: enfermeira, nutricionista, psicóloga, família" />
          </label>
          <label className="sm:col-span-3">
            <span className="rotulo">O que mudou (opcional)</span>
            <textarea name="observacao" className="campo min-h-16" />
          </label>
          <button className="botao sm:col-span-3 sm:justify-self-start">Registrar revisão (próxima em 3 meses)</button>
        </form>
      </section>

      <article className="space-y-4 rounded-2xl border border-slate-200 bg-white p-8 text-slate-900 print:rounded-none print:border-0 print:p-0">
        <header className="flex items-center gap-4 border-b-2 border-slate-400 pb-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-instituicao.jpeg" alt="" className="h-24 w-24 object-contain" />
          <div className="flex-1">
            <p className="text-xl font-bold">{inst?.nome ?? "ILPI"}</p>
            <p className="text-xs text-slate-600">{[inst?.cnpj && `CNPJ ${inst.cnpj}`, inst?.endereco, inst?.telefone].filter(Boolean).join(" · ")}</p>
            <p className="mt-1 text-lg font-bold uppercase">Plano Individual de Atendimento (PIA)</p>
          </div>
        </header>

        <Bloco titulo="Dados gerais">
          <Grade>
            <Campo rotulo="Nome da ILPI" valor={inst?.nome} />
            <Campo rotulo="CNPJ" valor={inst?.cnpj} />
            <Campo rotulo="Endereço" valor={inst?.endereco} />
            <Campo rotulo="Responsável técnico" valor={inst?.responsavel_tecnico} />
            <Campo rotulo="Data de entrada do idoso" valor={dataBr(f.data_entrada as string)} />
            <Campo rotulo="Revisão" valor={atual ? `${dataBr(atual.revisado_em)} (próxima até ${dataBr(atual.proxima_revisao)})` : `rascunho de ${dataBr(hoje)} (próxima até ${dataBr(proximaRevisaoPia(hoje))})`} />
          </Grade>
        </Bloco>

        <Bloco titulo="Dados do idoso">
          <Grade>
            <Campo rotulo="Nome" valor={r.nome} />
            <Campo rotulo="Nascimento" valor={r.data_nascimento ? `${dataBr(r.data_nascimento)}${idadeAnos !== null ? ` (${idadeAnos} anos)` : ""}` : ""} />
            <Campo rotulo="Documento" valor={f.documento as string} />
            <Campo rotulo="Estado civil" valor={nomes(ESTADO_CIVIL, f.estado_civil)} />
            <Campo rotulo="Cônjuge" valor={[f.conjuge_nome, f.conjuge_situacao].filter(Boolean).join(", ")} />
            <Campo rotulo="Número de filhos" valor={f.num_filhos as number} />
            <Campo rotulo="Endereço anterior" valor={f.endereco_anterior as string} largo />
            <Campo rotulo="Motivo da opção pela moradia na ILPI" valor={f.motivo_moradia as string} largo />
          </Grade>
        </Bloco>

        <Bloco titulo="Vínculos familiares">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-400">
                <th className="py-1 pr-2">Nome</th>
                <th className="pr-2">Parentesco</th>
                <th className="pr-2">Endereço</th>
                <th>Telefone</th>
              </tr>
            </thead>
            <tbody>
              {fams.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-1 text-slate-400">nenhum familiar cadastrado</td>
                </tr>
              )}
              {fams.map((x) => (
                <tr key={x.id} className="border-b border-slate-200">
                  <td className="py-1 pr-2">{x.nome}</td>
                  <td className="pr-2">{x.parentesco}</td>
                  <td className="pr-2">{x.endereco}</td>
                  <td>{x.telefone}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Bloco>

        <Bloco titulo="Relações familiares e intervenções">
          <Campo
            rotulo="Familiar ou pessoa impossibilitada de visitar"
            valor={fams.some((x) => x.impedido_visita) ? fams.filter((x) => x.impedido_visita).map((x) => `${x.nome} (${x.parentesco ?? "vínculo não informado"})${x.motivo_impedimento ? `: ${x.motivo_impedimento}` : ""}`).join("; ") : "Não"}
          />
          <Campo rotulo="Relação dos familiares com a pessoa idosa" valor={f.relacao_familia_com_idoso as string} />
          <Campo rotulo="Relação da pessoa idosa com os familiares" valor={f.relacao_idoso_com_familia as string} />
          <Campo rotulo="Visão da equipe" valor={f.visao_equipe as string} />
          <Campo rotulo="Providências e intervenções para os vínculos familiares e sociais" valor={f.intervencoes_vinculos as string} />
        </Bloco>

        <Bloco titulo="Atividades propostas à pessoa idosa">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-400">
                <th className="py-1 pr-2">Atividade</th>
                <th className="pr-2">Frequência</th>
                <th>Objetivo</th>
              </tr>
            </thead>
            <tbody>
              {atividades.length === 0 && (
                <tr>
                  <td colSpan={3} className="py-1 text-slate-400">nenhuma atividade cadastrada</td>
                </tr>
              )}
              {atividades.map((x, i) => (
                <tr key={i} className="border-b border-slate-200">
                  <td className="py-1 pr-2">{x.atividade}</td>
                  <td className="pr-2">{x.frequencia}</td>
                  <td>{x.objetivo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Bloco>

        <Bloco titulo="Representação legal, renda e benefícios">
          <Grade>
            <Campo rotulo="Representante legal" valor={(f.representante_legal as string) || (fichaBruta ? "o próprio idoso" : "")} />
            <Campo rotulo="Curatelado" valor={fichaBruta ? (f.curatelado ? `Sim${f.curador_nome ? `, curador(a): ${f.curador_nome}` : ""}` : "Não") : ""} />
            <Campo rotulo="Renda e benefícios" valor={[nomes(RENDA, f.renda), f.renda_trabalho].filter(Boolean).join(": ")} />
            <Campo rotulo="Administra os recursos" valor={nomes(ADMINISTRA, f.administra_recursos)} />
            <Campo rotulo="Quem administra" valor={f.quem_administra as string} />
            <Campo rotulo="Procuração" valor={f.procuracao_nome as string} />
            <Campo
              rotulo="Manutenção na ILPI paga"
              valor={[nomes(PAGA_POR, f.manutencao_paga_por), f.valor_manutencao != null && `R$ ${Number(f.valor_manutencao).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`].filter(Boolean).join(" · ")}
              largo
            />
          </Grade>
        </Bloco>

        <Bloco titulo="Sobre o idoso">
          <Grade>
            <Campo rotulo="Hábitos e vícios" valor={f.habitos as string} />
            <Campo rotulo="Preferências culturais e de lazer" valor={f.preferencias as string} />
            <Campo rotulo="Escolaridade" valor={f.escolaridade as string} />
            <Campo rotulo="Profissão" valor={f.profissao as string} />
            <Campo rotulo="Religião" valor={f.religiao as string} />
          </Grade>
        </Bloco>

        <Bloco titulo="Grau de dependência">
          <Campo
            rotulo="Grau"
            valor={grau ? `${GRAU_ROMANO[grau as Grau]}${d ? ` (avaliado em ${dataBr(d.avaliado_em)}${d.autor ? ` por ${d.autor.nome}${d.autor.registro_profissional ? `, ${d.autor.registro_profissional}` : ""}` : ""})` : ""}` : ""}
          />
          {d && <p>{ABVDS.map((x) => `${x.texto}: ${textoAbvd(x.id, d.respostas[x.id]).toLowerCase()}`).join(" · ")}</p>}
          <Campo rotulo="Necessita auxílio em" valor={[nomes(AUXILIO, f.necessita_auxilio), f.necessita_auxilio_outras].filter(Boolean).join(": ")} />
          {d?.cuidados_enfermagem && <Campo rotulo="Cuidados de enfermagem" valor={d.cuidados_enfermagem} />}
          {d?.dispositivos && <Campo rotulo="Dispositivos assistivos" valor={d.dispositivos} />}
          {d?.frequencia_decubito && <Campo rotulo="Mudança de decúbito" valor={d.frequencia_decubito} />}
        </Bloco>

        <Bloco titulo="Condição de autonomia e informações clínicas">
          <Grade>
            <Campo
              rotulo="Condição de autonomia"
              valor={f.autonomia_cognitiva === "com_comprometimento" ? "com comprometimento cognitivo" : f.autonomia_cognitiva === "sem_comprometimento" ? "sem comprometimento cognitivo" : ""}
            />
            <Campo rotulo="Alergias" valor={r.alergias || "nenhuma"} />
            <Campo rotulo="Diagnósticos" valor={r.diagnosticos} largo />
            <Campo rotulo="Plano de saúde" valor={[r.plano_saude, r.cartao_sus && `SUS ${r.cartao_sus}`].filter(Boolean).join(" · ")} />
            <Campo rotulo="Médico e UBS de referência" valor={[f.medico_responsavel, f.unidade_saude].filter(Boolean).join(" · ")} />
            <Campo rotulo="Risco de queda (Morse)" valor={morse ? `${NOMES_RISCO[morse.risco as Risco]}, ${morse.pontos} pontos em ${dataBr(morse.avaliado_em)}` : ""} />
            <Campo rotulo="Risco de lesão por pressão (Braden)" valor={braden ? `${NOMES_RISCO_BRADEN[braden.risco as RiscoBraden]}, ${braden.pontos} pontos em ${dataBr(braden.avaliado_em)}` : ""} />
            <Campo rotulo="Estado nutricional (MAN)" valor={man ? `${NOMES_CLASSIFICACAO[man.classificacao as Classificacao]} em ${dataBr(man.avaliado_em)}` : ""} />
            <Campo rotulo="Alimentação" valor={[textoResposta(pergunta("via_alimentar"), a.via_alimentar), textoResposta(pergunta("consistencia"), a.consistencia)].filter((x) => x !== "não informado").join(", ")} />
            <Campo rotulo="Diagnósticos neurológicos" valor={a.doencas_neuro ? textoResposta(pergunta("doencas_neuro"), a.doencas_neuro) : ""} />
            <Campo rotulo="Da anamnese" valor={sim.map((p) => `${p.texto.replace("?", "")}${a[p.id]?.d ? ` (${a[p.id]?.d})` : ""}`).join("; ")} largo />
            <Campo
              rotulo="Medicamentos em uso"
              valor={(remedios ?? [])
                .map((m) => `${m.medicamento}${m.apresentacao ? ` ${m.apresentacao}` : ""}, ${m.dose} (${m.se_necessario ? "se necessário" : (m.horarios as string[]).map((h) => h.slice(0, 5)).join(", ")})`)
                .join("; ")}
              largo
            />
          </Grade>
          <Campo rotulo="Breve histórico" valor={f.historico as string} />
          <Campo rotulo="Situação atual" valor={f.historico_atual as string} />
        </Bloco>

        {revs.length > 0 && (
          <Bloco titulo="Histórico de revisões">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-400">
                  <th className="py-1 pr-2">Data</th>
                  <th className="pr-2">Motivo</th>
                  <th className="pr-2">Participantes</th>
                  <th>Registrado por</th>
                </tr>
              </thead>
              <tbody>
                {revs.map((x) => (
                  <tr key={x.id} className="border-b border-slate-200 align-top">
                    <td className="py-1 pr-2">{dataBr(x.revisado_em)}</td>
                    <td className="pr-2">
                      {MOTIVOS_PIA.find(([m]) => m === x.motivo)?.[1]}
                      {x.observacao ? `: ${x.observacao}` : ""}
                    </td>
                    <td className="pr-2">{x.participantes}</td>
                    <td>{x.autor?.nome}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Bloco>
        )}

        <footer className="grid grid-cols-1 gap-10 pt-12 text-center text-sm sm:grid-cols-3 print:grid-cols-3">
          <div className="border-t border-slate-500 pt-1">
            Responsável técnico
            <br />
            {inst?.responsavel_tecnico}
          </div>
          <div className="border-t border-slate-500 pt-1">Responsável pelo preenchimento</div>
          <div className="border-t border-slate-500 pt-1">Idoso ou representante legal</div>
        </footer>
        <p className="text-center text-xs text-slate-500">
          Data: {dataBr(hoje)} · RDC ANVISA nº 502/2021 · Revisão a cada 3 meses ou quando necessário
        </p>
      </article>
    </main>
  );
}
