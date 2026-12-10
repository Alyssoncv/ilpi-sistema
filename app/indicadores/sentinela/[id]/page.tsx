import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import BotaoImprimir from "@/components/BotaoImprimir";
import Cabecalho from "@/components/indicadores/Cabecalho";
import Moldura from "@/components/Moldura";
import { COMUNICACOES, ENCAMINHAMENTOS, faltasSentinela, TIPOS_SENTINELA, type Comunicacao, type TipoSentinela } from "@/lib/indicadores";
import { idade } from "@/lib/pia";
import { exigirPerfil } from "@/lib/sessao";
import { podeIndicadores } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { FUSO } from "@/lib/tarefas";
import { salvarSentinela } from "../../acoes";

type Evento = {
  id: string;
  tipo: TipoSentinela;
  ocorrido_em: string;
  local: string | null;
  testemunha: string | null;
  descricao: string | null;
  lesoes: string | null;
  conduta: string | null;
  encaminhamento: keyof typeof ENCAMINHAMENTOS | null;
  remocao_destino: string | null;
  comunicacoes: Record<string, Comunicacao> | null;
  medidas: string | null;
  residente_id: string;
  residente: { nome: string; quarto: string | null; data_nascimento: string | null } | null;
  autor: { nome: string } | null;
};

/** Notificação de evento sentinela (FORM-02): queda com lesão ou tentativa de suicídio. */
export default async function Sentinela({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil();
  if (!podeIndicadores(perfil)) redirect("/");
  const { id } = await params;
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data }, { data: inst }] = await Promise.all([
    sb
      .from("eventos_sentinela")
      .select("*, residente:residentes(nome, quarto, data_nascimento), autor:perfis!eventos_sentinela_criado_por_fkey(nome)")
      .eq("id", id)
      .maybeSingle(),
    sb.from("config_instituicao").select("nome, cnpj, responsavel_tecnico").maybeSingle(),
  ]);
  if (!data) notFound();
  const e = data as unknown as Evento;
  const com = e.comunicacoes ?? {};
  const falta = faltasSentinela(e);
  const quando = (t: string) => new Date(t).toLocaleString("pt-BR", { timeZone: FUSO, dateStyle: "short", timeStyle: "short" });
  const quandoLocal = (t?: string) => (t ? new Date(t).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");
  const anos = e.residente?.data_nascimento ? idade(e.residente.data_nascimento, new Date().toISOString().slice(0, 10)) : null;
  const linha = (rotulo: string, valor: string | null | undefined) => (
    <p>
      <b>{rotulo}:</b> {valor || "—"}
    </p>
  );

  return (
    <Moldura perfil={perfil} atual="/indicadores">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16 print:max-w-none print:p-0">
        <div className="space-y-1 print:hidden">
          <Link href="/indicadores" className="text-sm font-semibold text-teal-800">
            ← Indicadores
          </Link>
          <h1 className="text-2xl font-bold">
            {TIPOS_SENTINELA[e.tipo]}: {e.residente?.nome}
          </h1>
          <Avisos aviso={sp.aviso} erro={sp.erro} />
          {falta.length > 0 && (
            <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-900">
              Falta preencher: {falta.join(", ")}. A vigilância sanitária deve ser avisada imediatamente (RDC 502, art. 55).
            </p>
          )}
          {e.tipo === "queda_lesao" && (
            <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
              Depois de uma queda, refaça a Escala de Morse.{" "}
              <Link href={`/prontuario/${e.residente_id}/morse`} className="font-semibold underline">
                Abrir risco de queda
              </Link>
            </p>
          )}
        </div>

        <form action={salvarSentinela} className="cartao grid gap-3 sm:grid-cols-2 print:hidden">
          <input type="hidden" name="id" value={e.id} />
          <p className="text-sm text-slate-600 sm:col-span-2">
            Registrado por {e.autor?.nome ?? "—"} em {quando(e.ocorrido_em)}.
          </p>
          <label>
            <span className="rotulo">Local</span>
            <input name="local" className="campo" defaultValue={e.local ?? ""} placeholder="Ex.: banheiro do quarto 3" />
          </label>
          <label>
            <span className="rotulo">Testemunha</span>
            <input name="testemunha" className="campo" defaultValue={e.testemunha ?? ""} placeholder="Quem viu (ou ninguém)" />
          </label>
          <label className="sm:col-span-2">
            <span className="rotulo">Descrição do evento</span>
            <textarea name="descricao" rows={3} className="campo" defaultValue={e.descricao ?? ""} />
          </label>
          <label className="sm:col-span-2">
            <span className="rotulo">Lesões</span>
            <textarea name="lesoes" rows={2} className="campo" defaultValue={e.lesoes ?? ""} />
          </label>
          <label className="sm:col-span-2">
            <span className="rotulo">Conduta imediata</span>
            <textarea name="conduta" rows={2} className="campo" defaultValue={e.conduta ?? ""} />
          </label>
          <label>
            <span className="rotulo">Encaminhamento</span>
            <select name="encaminhamento" className="campo" defaultValue={e.encaminhamento ?? ""}>
              <option value="">Escolha</option>
              {Object.entries(ENCAMINHAMENTOS).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            <span className="rotulo">Para onde (se removido)</span>
            <input name="remocao_destino" className="campo" defaultValue={e.remocao_destino ?? ""} placeholder="Ex.: UPA, hospital" />
          </label>
          <fieldset className="space-y-2 sm:col-span-2">
            <legend className="rotulo">Comunicações</legend>
            {COMUNICACOES.map((c) => (
              <div key={c.chave} className="grid gap-2 sm:grid-cols-[10rem_1fr_1fr_1fr] sm:items-center">
                <span className="text-sm font-semibold">{c.nome}</span>
                <input type="datetime-local" name={`${c.chave}_quando`} className="campo" defaultValue={com[c.chave]?.quando ?? ""} aria-label={`${c.nome}: quando`} />
                <input name={`${c.chave}_meio`} className="campo" defaultValue={com[c.chave]?.meio ?? ""} placeholder="Meio (telefone, e-mail...)" aria-label={`${c.nome}: meio`} />
                <input name={`${c.chave}_quem`} className="campo" defaultValue={com[c.chave]?.quem ?? ""} placeholder="Falou com quem" aria-label={`${c.nome}: quem`} />
              </div>
            ))}
          </fieldset>
          <label className="sm:col-span-2">
            <span className="rotulo">Medidas para evitar que se repita</span>
            <textarea name="medidas" rows={2} className="campo" defaultValue={e.medidas ?? ""} />
          </label>
          <button className="botao sm:col-span-2 sm:justify-self-start">Salvar</button>
        </form>

        <div className="flex justify-end print:hidden">
          <BotaoImprimir />
        </div>
        <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-900 print:rounded-none print:border-0 print:p-0">
          <Cabecalho inst={inst} titulo="Notificação de evento sentinela" sub="RDC ANVISA nº 502/2021, art. 55 · Comunicar à vigilância sanitária imediatamente" />
          <div className="grid gap-1 sm:grid-cols-2 print:grid-cols-2">
            {linha("Evento", TIPOS_SENTINELA[e.tipo])}
            {linha("Data e hora", quando(e.ocorrido_em))}
            {linha("Residente", e.residente?.nome)}
            {linha("Idade", anos !== null ? `${anos} anos` : null)}
            {linha("Quarto", e.residente?.quarto)}
            {linha("Local", e.local)}
            {linha("Testemunha", e.testemunha)}
            {linha("Encaminhamento", e.encaminhamento ? ENCAMINHAMENTOS[e.encaminhamento] + (e.remocao_destino ? ` (${e.remocao_destino})` : "") : null)}
          </div>
          {linha("Descrição", e.descricao)}
          {linha("Lesões", e.lesoes)}
          {linha("Conduta imediata", e.conduta)}
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="bg-slate-200">
                {["Comunicado a", "Quando", "Meio", "Com quem"].map((c) => (
                  <th key={c} className="border border-slate-300 px-2 py-1 font-semibold">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMUNICACOES.map((c) => (
                <tr key={c.chave}>
                  <td className="border border-slate-300 px-2 py-1">{c.nome}</td>
                  <td className="border border-slate-300 px-2 py-1">{quandoLocal(com[c.chave]?.quando) || "—"}</td>
                  <td className="border border-slate-300 px-2 py-1">{com[c.chave]?.meio || "—"}</td>
                  <td className="border border-slate-300 px-2 py-1">{com[c.chave]?.quem || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {linha("Medidas para evitar que se repita", e.medidas)}
          <div className="grid grid-cols-2 gap-8 pt-10 text-center text-xs">
            <p className="border-t border-slate-500 pt-1">{inst?.responsavel_tecnico ?? "Responsável técnico(a)"}</p>
            <p className="border-t border-slate-500 pt-1">Data</p>
          </div>
        </article>
      </main>
    </Moldura>
  );
}
