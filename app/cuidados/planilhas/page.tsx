import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import BotaoImprimir from "@/components/BotaoImprimir";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { REFEICOES, type Refeicao } from "@/lib/cardapio";
import {
  ENGAJAMENTO, faixaDecubito, horaSP, limitesMes, mediaAceitacao, META_AGUA_PADRAO, momentoAgua, TIPOS_ATIVIDADE, TIPOS_BANHO, ultimaPorRefeicao,
} from "@/lib/cuidados";
import { diaLocal, FUSO } from "@/lib/tarefas";

const TIPOS = [
  ["alimentacao", "Alimentação e aceitação"],
  ["hidratacao", "Hidratação"],
  ["higiene", "Banhos e higiene"],
  ["decubito", "Mudança de decúbito"],
  ["atividades", "Participação em atividades"],
] as const;
type Tipo = (typeof TIPOS)[number][0];

const dataBr = (d: string) => d.split("-").reverse().join("/");
const diaSP = (iso: string) => diaLocal(new Date(iso));
const horaMin = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: FUSO, hour: "2-digit", minute: "2-digit" });
const sn = (b: boolean) => (b ? "S" : "N");

/** Busca todas as linhas, em páginas de 1.000 (limite do Supabase). */
async function tudo<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const saida: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error || !data) break;
    saida.push(...data);
    if (data.length < 1000) break;
  }
  return saida;
}

function Tabela({ cab, linhas, vazio }: { cab: string[]; linhas: ReactNode[][]; vazio: string }) {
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
        {linhas.length === 0 && (
          <tr>
            <td colSpan={cab.length} className="border border-slate-300 px-1.5 py-2 text-slate-500">{vazio}</td>
          </tr>
        )}
        {linhas.map((l, i) => (
          <tr key={i} className="break-inside-avoid">
            {l.map((c, j) => (
              <td key={j} className="border border-slate-300 px-1.5 py-1 align-top">{c}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function Planilhas({ searchParams }: { searchParams: Promise<{ tipo?: string; mes?: string; residente?: string }> }) {
  const perfil = await exigirPerfil();
  if (!podeEditarFicha(perfil)) redirect("/cuidados");
  const sp = await searchParams;
  const tipo: Tipo = (TIPOS.find(([t]) => t === sp.tipo)?.[0] ?? "alimentacao") as Tipo;
  const mes = /^\d{4}-\d{2}$/.test(sp.mes ?? "") ? sp.mes! : diaLocal(new Date()).slice(0, 7);
  const residenteFiltro = /^[0-9a-f-]{36}$/.test(sp.residente ?? "") ? sp.residente! : "";
  const { primeiro, ultimo, inicio, fim } = limitesMes(mes);
  const sb = await supabaseServidor();
  const [{ data: residentes }, { data: inst }] = await Promise.all([
    sb.from("residentes").select("id, nome").order("nome"),
    sb.from("config_instituicao").select("nome, cnpj").maybeSingle(),
  ]);
  const nome = new Map((residentes ?? []).map((r) => [r.id, r.nome]));
  const doFiltro = <T extends { residente_id: string }>(l: T[] | null) => (l ?? []).filter((x) => !residenteFiltro || x.residente_id === residenteFiltro);
  const porNome = (a: { residente_id: string }, b: { residente_id: string }) => (nome.get(a.residente_id) ?? "").localeCompare(nome.get(b.residente_id) ?? "");

  let cab: string[] = [];
  let linhas: ReactNode[][] = [];
  let nota = "";

  if (tipo === "alimentacao") {
    const data = await tudo((de, ate) =>
      sb.from("registros_alimentacao").select("residente_id, dia, refeicao, aceitacao, registrado_em, autor:perfis!registros_alimentacao_registrado_por_fkey(nome)").gte("dia", primeiro).lte("dia", ultimo).order("id").range(de, ate),
    );
    const grupos = new Map<string, { residente_id: string; dia: string; itens: { refeicao: Refeicao; aceitacao: number; registrado_em: string }[]; autores: Set<string> }>();
    for (const a of doFiltro(data as unknown as { residente_id: string; dia: string; refeicao: Refeicao; aceitacao: number; registrado_em: string; autor: { nome: string } | null }[])) {
      const k = `${a.dia}|${a.residente_id}`;
      const g = grupos.get(k) ?? { residente_id: a.residente_id, dia: a.dia, itens: [], autores: new Set<string>() };
      g.itens.push(a);
      if (a.autor) g.autores.add(a.autor.nome);
      grupos.set(k, g);
    }
    cab = ["Data", "Residente", ...REFEICOES.map((r) => r.nome), "Média do dia", "Responsável"];
    linhas = [...grupos.values()]
      .sort((a, b) => a.dia.localeCompare(b.dia) || porNome(a, b))
      .map((g) => {
        const u = ultimaPorRefeicao(g.itens);
        const media = mediaAceitacao(u);
        return [
          dataBr(g.dia),
          nome.get(g.residente_id),
          ...REFEICOES.map((r) => (u[r.id] === undefined ? "" : <span className={u[r.id]! < 50 ? "font-bold text-rose-700" : ""}>{u[r.id]}%</span>)),
          media === null ? "" : <span className={media < 75 ? "font-bold text-rose-700" : ""}>{media}%</span>,
          [...g.autores].join(", "),
        ];
      });
    nota = "Aceitação de 0 a 100% por refeição (vale o último registro). Em vermelho: refeição abaixo de 50% e média do dia abaixo de 75%. RDC 502/2021, art. 44 e Anexo (desnutrição).";
  } else if (tipo === "hidratacao") {
    const [data, { data: metas }] = await Promise.all([
      tudo((de, ate) => sb.from("registros_hidratacao").select("residente_id, momento, ml, autor:perfis!registros_hidratacao_registrado_por_fkey(nome)").gte("momento", inicio).lt("momento", fim).order("id").range(de, ate)),
      sb.from("metas_cuidado").select("residente_id, meta_agua_ml"),
    ]);
    const meta = new Map((metas ?? []).map((m) => [m.residente_id, m.meta_agua_ml]));
    const grupos = new Map<string, { residente_id: string; dia: string; col: Partial<Record<Refeicao, number>>; total: number; autores: Set<string> }>();
    for (const h of doFiltro(data as unknown as { residente_id: string; momento: string; ml: number; autor: { nome: string } | null }[])) {
      const dia = diaSP(h.momento);
      const k = `${dia}|${h.residente_id}`;
      const g = grupos.get(k) ?? { residente_id: h.residente_id, dia, col: {}, total: 0, autores: new Set<string>() };
      const c = momentoAgua(horaSP(h.momento));
      g.col[c] = (g.col[c] ?? 0) + h.ml;
      g.total += h.ml;
      if (h.autor) g.autores.add(h.autor.nome);
      grupos.set(k, g);
    }
    cab = ["Data", "Residente", "Meta (mL)", ...REFEICOES.map((r) => r.nome), "Total (mL)", "Meta atingida", "Responsável"];
    linhas = [...grupos.values()]
      .sort((a, b) => a.dia.localeCompare(b.dia) || porNome(a, b))
      .map((g) => {
        const m = meta.get(g.residente_id) ?? META_AGUA_PADRAO;
        return [
          dataBr(g.dia),
          nome.get(g.residente_id),
          m,
          ...REFEICOES.map((r) => g.col[r.id] ?? ""),
          g.total,
          g.total >= m ? "Sim" : <span className="font-bold text-rose-700">Não</span>,
          [...g.autores].join(", "),
        ];
      });
    nota = "Água registrada no app, somada pelo horário em que foi tomada. Meta definida pela enfermeira (padrão 1.500 mL). RDC 502/2021, Anexo (incidência de desidratação).";
  } else if (tipo === "higiene") {
    const data = await tudo((de, ate) =>
      sb
        .from("registros_higiene")
        .select("residente_id, momento, tipo, higiene_oral, unhas, troca_roupa, pele_alterada, pele_obs, observacao, autor:perfis!registros_higiene_registrado_por_fkey(nome)")
        .gte("momento", inicio)
        .lt("momento", fim)
        .order("momento")
        .order("id")
        .range(de, ate),
    );
    cab = ["Data", "Hora", "Residente", "Tipo", "Higiene oral", "Unhas", "Pele (integridade, lesões)", "Troca de roupa", "Observação", "Cuidador(a)"];
    linhas = doFiltro(data as unknown as { residente_id: string; momento: string; tipo: string; higiene_oral: boolean; unhas: boolean; troca_roupa: boolean; pele_alterada: boolean; pele_obs: string | null; observacao: string | null; autor: { nome: string } | null }[]).map((h) => [
      dataBr(diaSP(h.momento)),
      horaMin(h.momento),
      nome.get(h.residente_id),
      TIPOS_BANHO.find(([t]) => t === h.tipo)?.[1],
      sn(h.higiene_oral),
      sn(h.unhas),
      h.pele_alterada ? <span className="font-bold text-rose-700">{h.pele_obs}</span> : "Íntegra",
      sn(h.troca_roupa),
      h.observacao ?? "",
      h.autor?.nome,
    ]);
    nota = "Inspeção de pele a cada banho. Pele alterada vira intercorrência no prontuário (lesão por pressão e escabiose são indicadores da RDC 502/2021). Art. 41.";
  } else if (tipo === "decubito") {
    const data = await tudo((de, ate) =>
      sb
        .from("registros_decubito")
        .select("residente_id, momento, posicao, pele_alterada, pele_obs, autor:perfis!registros_decubito_registrado_por_fkey(nome)")
        .gte("momento", inicio)
        .lt("momento", fim)
        .order("momento")
        .order("id")
        .range(de, ate),
    );
    const horas = Array.from({ length: 12 }, (_, i) => i * 2);
    const grupos = new Map<string, { residente_id: string; dia: string; col: Record<number, string>; pele: string[]; autores: Set<string> }>();
    for (const d of doFiltro(data as unknown as { residente_id: string; momento: string; posicao: string; pele_alterada: boolean; pele_obs: string | null; autor: { nome: string } | null }[])) {
      const dia = diaSP(d.momento);
      const k = `${dia}|${d.residente_id}`;
      const g = grupos.get(k) ?? { residente_id: d.residente_id, dia, col: {}, pele: [], autores: new Set<string>() };
      g.col[faixaDecubito(horaSP(d.momento))] = d.posicao;
      if (d.pele_alterada && d.pele_obs) g.pele.push(d.pele_obs);
      if (d.autor) g.autores.add(d.autor.nome);
      grupos.set(k, g);
    }
    cab = ["Data", "Residente", ...horas.map((h) => `${String(h).padStart(2, "0")}h`), "Pele", "Responsável"];
    linhas = [...grupos.values()]
      .sort((a, b) => a.dia.localeCompare(b.dia) || porNome(a, b))
      .map((g) => [
        dataBr(g.dia),
        nome.get(g.residente_id),
        ...horas.map((h) => g.col[h] ?? ""),
        g.pele.length ? <span className="font-bold text-rose-700">{g.pele.join("; ")}</span> : "N",
        [...g.autores].join(", "),
      ]);
    nota = "Códigos: DD = decúbito dorsal; DLE = lateral esquerdo; DLD = lateral direito; DV = ventral; SENT = sentado. Intervalo definido pela enfermeira no plano individual.";
  } else {
    const { data } = await sb
      .from("atividades")
      .select("titulo, tipo, realizada_em, autor:perfis!atividades_registrado_por_fkey(nome), participacoes:atividade_participacoes(residente_id, participou, motivo, engajamento)")
      .gte("realizada_em", inicio)
      .lt("realizada_em", fim)
      .order("realizada_em");
    cab = ["Data", "Hora", "Atividade", "Tipo", "Residente", "Participou", "Motivo da não participação", "Engajamento", "Responsável"];
    linhas = ((data ?? []) as unknown as { titulo: string; tipo: string; realizada_em: string; autor: { nome: string } | null; participacoes: { residente_id: string; participou: boolean; motivo: string | null; engajamento: string | null }[] }[]).flatMap((a) =>
      doFiltro(a.participacoes)
        .sort(porNome)
        .map((p) => [
          dataBr(diaSP(a.realizada_em)),
          horaMin(a.realizada_em),
          a.titulo,
          TIPOS_ATIVIDADE.find(([t]) => t === a.tipo)?.[1],
          nome.get(p.residente_id),
          sn(p.participou),
          p.participou ? "" : (p.motivo ?? ""),
          ENGAJAMENTO.find(([e]) => e === p.engajamento)?.[1] ?? "",
          a.autor?.nome,
        ]),
    );
    nota = "A participação é sempre voluntária. A recusa é respeitada e registrada. RDC 502/2021, art. 6º, VIII e IX.";
  }

  const titulo = TIPOS.find(([t]) => t === tipo)![1];
  const mesTexto = new Date(`${mes}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <main className="mx-auto max-w-6xl space-y-4 p-4 print:max-w-none print:p-0">
      <style>{"@media print { @page { size: A4 landscape; margin: 10mm; } }"}</style>
      <div className="space-y-3 print:hidden">
        <Link href="/cuidados" className="text-sm font-semibold text-teal-800">
          ← Registros do dia
        </Link>
        <form className="cartao grid gap-3 sm:grid-cols-4 sm:items-end">
          <label>
            <span className="rotulo">Planilha</span>
            <select name="tipo" className="campo" defaultValue={tipo}>
              {TIPOS.map(([v, t]) => (
                <option key={v} value={v}>{t}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="rotulo">Mês</span>
            <input type="month" name="mes" className="campo" defaultValue={mes} />
          </label>
          <label>
            <span className="rotulo">Residente</span>
            <select name="residente" className="campo" defaultValue={residenteFiltro}>
              <option value="">Todos</option>
              {(residentes ?? []).map((r) => (
                <option key={r.id} value={r.id}>{r.nome}</option>
              ))}
            </select>
          </label>
          <button className="botao-secundario">Mostrar</button>
        </form>
        <BotaoImprimir />
      </div>

      <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 print:rounded-none print:border-0 print:p-0">
        <header className="flex items-center gap-3 border-b-2 border-slate-400 pb-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-instituicao.jpeg" alt="" className="h-14 w-14 object-contain" />
          <div>
            <p className="font-bold">
              {inst?.nome ?? "ILPI"}
              {inst?.cnpj && <span className="font-normal text-slate-600"> · CNPJ {inst.cnpj}</span>}
            </p>
            <p className="text-lg font-bold uppercase">Planilha de {titulo.toLowerCase()}</p>
            <p className="text-xs text-slate-600">
              RDC ANVISA nº 502/2021 · Período: {mesTexto}
              {residenteFiltro && ` · ${nome.get(residenteFiltro)}`}
            </p>
          </div>
        </header>
        <Tabela cab={cab} linhas={linhas} vazio="Nenhum registro neste mês." />
        <p className="text-xs text-slate-600">{nota}</p>
        <p className="text-xs text-slate-500">Gerada pelo sistema em {new Date().toLocaleString("pt-BR", { timeZone: FUSO })}. Cada registro guarda quem fez e a hora.</p>
      </article>
    </main>
  );
}
