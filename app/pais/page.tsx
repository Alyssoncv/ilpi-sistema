import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import Avisos from "@/components/Avisos";
import BotaoImprimir from "@/components/BotaoImprimir";
import Cabecalho from "@/components/indicadores/Cabecalho";
import Moldura from "@/components/Moldura";
import type { Anamnese } from "@/lib/admissao";
import { diasReavaliacaoBraden, proximaBraden } from "@/lib/braden";
import { formatarTaxa, INDICADORES, somaAno, taxa, type Indicadores } from "@/lib/indicadores";
import { proximaMorse } from "@/lib/morse";
import { CRITERIOS, patologias, perfilResidentes, situacaoPais, type CriterioAval, type LinhaRede, type Meta, type ResidentePais } from "@/lib/pais";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha, podeIndicadores } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { diaLocal } from "@/lib/tarefas";
import { cobertura, type RegistroVacina } from "@/lib/vacinas";
import { salvarAvaliacaoPais } from "./acoes";

type Plano = {
  id: string;
  versao: string;
  descricao: string | null;
  vigencia_inicio: string;
  vigencia_fim: string;
  articulacao: { orgao?: string; contato?: string; pactuacoes?: string };
  rede: LinhaRede[];
  cuidados: Record<string, string>;
  outras_condicoes: string | null;
  metas: Meta[];
  criado_em: string;
  atualizado_em: string | null;
};
type Avaliacao = { ano: number; avaliado_em: string } & Record<"acesso" | "resolubilidade" | "humanizacao", CriterioAval>;

const TOM = { vermelho: "bg-rose-100 text-rose-800", amarelo: "bg-amber-100 text-amber-900", verde: "bg-teal-100 text-teal-800" };
const dataBr = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");

function Secao({ n, titulo, children }: { n: number; titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-2 break-inside-avoid-page">
      <h2 className="border-b border-slate-300 pb-1 text-base font-bold">
        {n}. {titulo}
      </h2>
      {children}
    </section>
  );
}
function Tabela({ cab, linhas }: { cab: string[]; linhas: ReactNode[][] }) {
  return (
    <table className="w-full border-collapse text-left text-xs">
      <thead>
        <tr className="bg-slate-200">
          {cab.map((c) => (
            <th key={c} className="border border-slate-300 px-1.5 py-1 font-semibold">{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {linhas.map((l, i) => (
          <tr key={i}>
            {l.map((c, j) => (
              <td key={j} className="border border-slate-300 px-1.5 py-1 align-top">{c === "" || c === null || c === undefined ? "—" : c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** PAIS no formato do modelo da ILPI, com os dados do sistema. */
export default async function Pais({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil();
  if (!podeEditarFicha(perfil)) redirect("/");
  const pode = podeIndicadores(perfil);
  const sp = await searchParams;
  const hoje = diaLocal(new Date());
  const desde90 = new Date(Date.now() - 90 * 86400000).toISOString();
  const sb = await supabaseServidor();
  const [
    { data: planos },
    { data: residentes },
    { data: fichas },
    { data: mans },
    { data: inter },
    { data: vacinas },
    { data: morses },
    { data: bradens },
    { data: deps },
    { data: meses },
    { data: inst },
  ] = await Promise.all([
    sb.from("pais_planos").select("*").order("vigencia_inicio", { ascending: false }),
    sb.from("residentes").select("id, nome, data_nascimento, grau_dependencia, diagnosticos, plano_saude, cartao_sus").eq("ativo", true).order("nome"),
    sb.from("residentes_ficha").select("residente_id, sexo, curatelado, cuidados_paliativos, anamnese, medico_responsavel, unidade_saude, hospital_referencia, outros_servicos"),
    sb.from("avaliacoes_man").select("residente_id, classificacao, avaliado_em").order("avaliado_em", { ascending: false }),
    sb.from("registros_prontuario").select("residente_id, categoria").eq("tipo", "intercorrencia").in("categoria", ["Lesão por pressão", "Desidratação"]).gte("ocorrido_em", desde90),
    sb.from("vacinas_registros").select("residente_id, vacina, situacao, data"),
    sb.from("avaliacoes_morse").select("residente_id, avaliado_em").order("avaliado_em", { ascending: false }),
    sb.from("avaliacoes_braden").select("residente_id, avaliado_em").order("avaliado_em", { ascending: false }),
    sb.from("avaliacoes_dependencia").select("residente_id, respostas, avaliado_em").order("avaliado_em", { ascending: false }),
    sb.from("indicadores_mensais").select("*").order("mes", { ascending: false }).limit(12),
    sb.from("config_instituicao").select("nome, cnpj, endereco, telefone, responsavel_tecnico").maybeSingle(),
  ]);
  const lista = (planos ?? []) as Plano[];
  const plano = lista[0] ?? null;
  const { data: avals } = plano ? await sb.from("pais_avaliacoes").select("*").eq("plano_id", plano.id).order("ano") : { data: [] };
  const avaliacoes = (avals ?? []) as Avaliacao[];

  const primeiro = <T extends { residente_id: string }>(xs: T[] | null) => {
    const m = new Map<string, T>();
    for (const x of xs ?? []) if (!m.has(x.residente_id)) m.set(x.residente_id, x);
    return m;
  };
  const ficha = new Map((fichas ?? []).map((f) => [f.residente_id as string, f]));
  const man = primeiro(mans as { residente_id: string; classificacao: string }[] | null);
  const morse = primeiro(morses as { residente_id: string; avaliado_em: string }[] | null);
  const braden = primeiro(bradens as { residente_id: string; avaliado_em: string }[] | null);
  const dep = primeiro(deps as { residente_id: string; respostas: Record<string, string> }[] | null);
  const interc = (inter ?? []) as { residente_id: string; categoria: string }[];
  const rs: ResidentePais[] = (residentes ?? []).map((r) => {
    const f = ficha.get(r.id);
    return {
      ...r,
      sexo: f?.sexo ?? null,
      curatelado: !!f?.curatelado,
      cuidados_paliativos: !!f?.cuidados_paliativos,
      anamnese: (f?.anamnese as Anamnese) ?? null,
      medico_responsavel: f?.medico_responsavel ?? null,
      unidade_saude: f?.unidade_saude ?? null,
      hospital_referencia: f?.hospital_referencia ?? null,
      outros_servicos: f?.outros_servicos ?? null,
      man_desnutricao: man.get(r.id)?.classificacao === "desnutricao",
      lesao_pressao: interc.some((i) => i.residente_id === r.id && i.categoria === "Lesão por pressão"),
      desidratacao: interc.some((i) => i.residente_id === r.id && i.categoria === "Desidratação"),
    };
  });
  const p = perfilResidentes(rs, hoje);
  const pats = patologias(rs);
  const porRes = new Map<string, RegistroVacina[]>();
  for (const v of (vacinas ?? []) as (RegistroVacina & { residente_id: string })[]) porRes.set(v.residente_id, [...(porRes.get(v.residente_id) ?? []), v]);
  const gripe = cobertura("influenza", rs.map((r) => porRes.get(r.id) ?? []), hoje);
  const morseEmDia = rs.filter((r) => morse.has(r.id) && proximaMorse(morse.get(r.id)!.avaliado_em) >= hoje).length;
  const bradenEmDia = rs.filter((r) => {
    const b = braden.get(r.id);
    return b && proximaBraden(b.avaliado_em, diasReavaliacaoBraden(dep.get(r.id)?.respostas?.deambulacao, r.grau_dependencia)) >= hoje;
  }).length;
  const ind = ((meses ?? []) as (Indicadores & { mes: string })[]).reverse();
  const tot = somaAno(ind);
  const sit = situacaoPais(plano, avaliacoes.map((a) => a.ano), hoje);
  const anoAval = Number(hoje.slice(0, 4));
  const avalAtual = avaliacoes.find((a) => a.ano === anoAval);
  const pct = (n: number) => (p.total ? `${Math.round((n / p.total) * 100)}%` : "");

  return (
    <Moldura perfil={perfil} atual="/relatorios">
      <main className="mx-auto max-w-4xl space-y-4 p-4 pb-16 print:max-w-none print:p-0">
        <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
          <div>
            <h1 className="text-2xl font-bold">PAIS</h1>
            <p className="text-slate-600">Plano de Atenção Integral à Saúde. Feito a cada 2 anos e avaliado todo ano (RDC 502, arts. 36 a 38).</p>
            <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${TOM[sit.tom]}`}>{sit.texto}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {pode && plano && <Link href="/pais/editar" className="botao-secundario">Editar</Link>}
            {pode && <Link href="/pais/editar?novo=1" className="botao-secundario">{plano ? "Novo PAIS" : "Criar o PAIS"}</Link>}
            {plano && <BotaoImprimir />}
          </div>
        </div>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        {!plano && (
          <p className="cartao text-slate-600">
            Ainda não há PAIS. {pode ? "Toque em “Criar o PAIS”: o sistema já preenche o perfil, as doenças e os indicadores." : "A enfermeira RT ou o administrador cria."}
          </p>
        )}

        {plano && pode && (
          <form action={salvarAvaliacaoPais} className="cartao space-y-3 print:hidden">
            <input type="hidden" name="plano_id" value={plano.id} />
            <input type="hidden" name="ano" value={anoAval} />
            <div>
              <h2 className="text-lg font-bold">Avaliação anual de {anoAval} (art. 38)</h2>
              <p className="text-sm text-slate-600">Use os indicadores, as intercorrências, os eventos sentinela e as conversas com residentes e famílias como evidência.</p>
            </div>
            {CRITERIOS.map((c) => (
              <fieldset key={c.id} className="grid gap-2 border-t border-slate-100 pt-2 sm:grid-cols-3">
                <legend className="text-sm font-semibold">
                  {c.nome}: <span className="font-normal text-slate-600">{c.pergunta}</span>
                </legend>
                <textarea name={`${c.id}_evidencia`} rows={2} className="campo" placeholder="Evidência" aria-label={`${c.nome}: evidência`} defaultValue={avalAtual?.[c.id]?.evidencia ?? ""} />
                <textarea name={`${c.id}_resultado`} rows={2} className="campo" placeholder="Resultado" aria-label={`${c.nome}: resultado`} defaultValue={avalAtual?.[c.id]?.resultado ?? ""} />
                <textarea name={`${c.id}_acao`} rows={2} className="campo" placeholder="Ação de melhoria" aria-label={`${c.nome}: ação de melhoria`} defaultValue={avalAtual?.[c.id]?.acao ?? ""} />
              </fieldset>
            ))}
            <button className="botao-secundario">Salvar avaliação</button>
          </form>
        )}

        {plano && (
          <article className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-900 print:rounded-none print:border-0 print:p-0">
            <Cabecalho
              inst={inst}
              titulo="PAIS: Plano de Atenção Integral à Saúde"
              sub={`RDC ANVISA nº 502/2021, arts. 36 a 38 · Versão ${plano.versao} · Emitido em ${dataBr(hoje)}`}
            />
            <div className="grid gap-1 text-xs sm:grid-cols-2 print:grid-cols-2">
              <p><b>Endereço:</b> {inst?.endereco || "—"}</p>
              <p><b>Telefone:</b> {inst?.telefone || "—"}</p>
              <p><b>Responsável técnico:</b> {inst?.responsavel_tecnico || "—"}</p>
              <p><b>Vigência:</b> {dataBr(plano.vigencia_inicio)} a {dataBr(plano.vigencia_fim)}</p>
            </div>

            <Secao n={1} titulo="Base legal e vigência">
              <ul className="list-disc space-y-1 pl-5 text-xs">
                <li>A RDC ANVISA nº 502/2021 exige que a instituição elabore, a cada 2 anos, um Plano de Atenção Integral à Saúde dos residentes, em articulação com o gestor local de saúde (art. 36).</li>
                <li>O plano deve ser compatível com os princípios da universalização, equidade e integralidade; indicar os recursos de saúde disponíveis para cada residente, em todos os níveis de atenção, públicos ou privados, e as referências; prever a atenção integral nos aspectos de promoção, proteção e prevenção; e conter informações sobre as patologias incidentes e prevalentes nos residentes (art. 37, I a IV).</li>
                <li>A instituição avalia todo ano a implantação e a efetividade das ações, considerando no mínimo acesso, resolubilidade e humanização (art. 38).</li>
                <li>Referência técnica: Política Nacional de Saúde da Pessoa Idosa (Portaria GM/MS nº 2.528/2006).</li>
              </ul>
              <h3 className="text-xs font-bold">Articulação com o gestor local de saúde (art. 36)</h3>
              <Tabela
                cab={["Registro", "Informação"]}
                linhas={[
                  ["Órgão e pessoa contatada", plano.articulacao?.orgao],
                  ["Data e forma do contato", plano.articulacao?.contato],
                  ["Pactuações feitas", plano.articulacao?.pactuacoes],
                ]}
              />
            </Secao>

            <Secao n={2} titulo={`Perfil dos residentes (posição em ${dataBr(hoje)})`}>
              <Tabela
                cab={["Indicador", "Quantidade", "Observação"]}
                linhas={[
                  ["Total de residentes", p.total, ""],
                  ["Grau de dependência I / II / III", p.grau.join(" / "), p.semGrau ? `${p.semGrau} sem grau definido` : ""],
                  ["Sexo feminino / masculino", `${p.sexo.F} / ${p.sexo.M}`, p.sexo.sem ? `${p.sexo.sem} sem ficha de admissão` : ""],
                  ["60 a 69 / 70 a 79 / 80 anos ou mais", p.idades.join(" / "), [p.menos60 ? `${p.menos60} com menos de 60` : "", p.semIdade ? `${p.semIdade} sem data de nascimento` : ""].filter(Boolean).join("; ")],
                  ["Residentes em cuidados paliativos", p.paliativos, ""],
                  ["Residentes com curatela ou representante legal", p.curatela, ""],
                ]}
              />
            </Secao>

            <Secao n={3} titulo="Patologias incidentes e prevalentes (art. 37, IV)">
              <p className="text-xs text-slate-600">Contadas a partir da anamnese, dos diagnósticos do cadastro, da última MAN e das intercorrências dos últimos 90 dias.</p>
              <Tabela
                cab={["Condição", "Nº de residentes", "% dos residentes", "Cuidado previsto e POP"]}
                linhas={[
                  ...pats.map((c) => [c.nome, c.n, `${c.pct.toLocaleString("pt-BR")}%`, plano.cuidados?.[c.id] ?? c.cuidado]),
                  ...(plano.outras_condicoes ? [["Outras", "", "", plano.outras_condicoes]] : []),
                ]}
              />
            </Secao>

            <Secao n={4} titulo="Recursos de saúde da rede (art. 37, II)">
              <Tabela cab={["Nível de atenção", "Serviço", "Público ou privado", "Endereço e telefone", "Como acionar"]} linhas={(plano.rede ?? []).map((l) => [l.nivel, l.servico, l.tipo, l.contato, l.como])} />
            </Secao>

            <Secao n={5} titulo="Recursos de saúde por residente (art. 37, II)">
              <Tabela
                cab={["Residente", "SUS ou plano de saúde", "Médico assistente", "UBS de referência", "Hospital de referência", "Outros serviços"]}
                linhas={rs.map((r) => [r.nome, [r.plano_saude, r.cartao_sus ? `SUS ${r.cartao_sus}` : ""].filter(Boolean).join(" · "), r.medico_responsavel, r.unidade_saude, r.hospital_referencia, r.outros_servicos])}
              />
            </Secao>

            <Secao n={6} titulo="Promoção, proteção e prevenção (art. 37, III)">
              <ul className="list-disc space-y-1 pl-5 text-xs">
                <li>Vacinação conforme o Programa Nacional de Imunizações, com comprovação disponível (art. 39) e controle na planilha de cobertura vacinal. <b>Hoje: influenza em dia em {gripe ?? 0}% dos residentes.</b></li>
                <li>Risco de queda (Escala de Morse) na admissão, a cada 30 dias e após queda. <b>Hoje: {morseEmDia} de {p.total} em dia.</b></li>
                <li>Risco de lesão por pressão (Escala de Braden) na admissão, toda semana nos acamados ou cadeirantes, a cada 15 dias nos graus II e III e na mudança clínica. <b>Hoje: {bradenEmDia} de {p.total} em dia.</b></li>
                <li>Controle de peso, aceitação alimentar (6 refeições) e ingestão hídrica com meta por residente.</li>
                <li>Atividades físicas, cognitivas e de convivência adaptadas ao grau de dependência.</li>
                <li>Prevenção de violência e de isolamento social; higienização das mãos e prevenção de infecções.</li>
                <li>Encaminhamento imediato ao serviço de referência em intercorrência, com comunicação à família (art. 42). Eventos sentinela notificados na hora (art. 55).</li>
              </ul>
            </Secao>

            <Secao n={7} titulo="Indicadores do Anexo da RDC 502/2021">
              <p className="text-xs text-slate-600">
                Últimos {ind.length} meses fechados no sistema{ind.length ? ` (${dataBr(ind[0].mes).slice(3)} a ${dataBr(ind[ind.length - 1].mes).slice(3)})` : ""}. Taxa = casos ÷ residentes no dia 15 × 100.
              </p>
              <Tabela
                cab={["Indicador", "Casos no período", "Taxa média"]}
                linhas={INDICADORES.map((i) => [i.nome, ind.length ? tot[i.campo] : "", ind.length ? formatarTaxa(taxa(tot[i.campo], tot.residentes_dia15)) : ""])}
              />
            </Secao>

            <Secao n={8} titulo="Metas do período">
              <Tabela cab={["Meta", "Como medir", "Prazo", "Responsável"]} linhas={(plano.metas ?? []).map((m) => [m.meta, m.medida, m.prazo, m.responsavel])} />
            </Secao>

            <Secao n={9} titulo="Avaliação anual (art. 38)">
              {avaliacoes.length === 0 && <p className="text-xs text-slate-600">Ainda sem avaliação anual registrada.</p>}
              {avaliacoes.map((a) => (
                <div key={a.ano} className="space-y-1">
                  <h3 className="text-xs font-bold">{a.ano} (avaliado em {dataBr(a.avaliado_em)})</h3>
                  <Tabela cab={["Critério", "Evidência", "Resultado", "Ação de melhoria"]} linhas={CRITERIOS.map((c) => [c.nome, a[c.id]?.evidencia, a[c.id]?.resultado, a[c.id]?.acao])} />
                </div>
              ))}
            </Secao>

            <Secao n={10} titulo="Referências legais">
              <ul className="list-disc pl-5 text-xs">
                <li>RDC ANVISA nº 502/2021, arts. 36 a 39, 42, 43, 55 e 60 e Anexo</li>
                <li>Lei nº 10.741/2003 (Estatuto da Pessoa Idosa)</li>
                <li>Portaria GM/MS nº 2.528/2006 (Política Nacional de Saúde da Pessoa Idosa)</li>
              </ul>
            </Secao>

            <Secao n={11} titulo="Histórico de revisões">
              <Tabela cab={["Versão", "Data", "Vigência", "Descrição"]} linhas={[...lista].reverse().map((x) => [x.versao, dataBr(x.atualizado_em ?? x.criado_em), `${dataBr(x.vigencia_inicio)} a ${dataBr(x.vigencia_fim)}`, x.descricao])} />
            </Secao>

            <Secao n={12} titulo="Aprovação e assinaturas">
              <div className="grid grid-cols-2 gap-8 pt-10 text-center text-xs">
                <p className="border-t border-slate-500 pt-1">
                  {inst?.responsavel_tecnico || "Responsável técnico(a)"}
                  <br />
                  Assinatura e data
                </p>
                <p className="border-t border-slate-500 pt-1">
                  Dirigente da instituição
                  <br />
                  Assinatura e data
                </p>
              </div>
            </Secao>
          </article>
        )}
      </main>
    </Moldura>
  );
}
