import Link from "next/link";
import Avisos from "@/components/Avisos";
import BotaoImprimir from "@/components/BotaoImprimir";
import Cabecalho from "@/components/indicadores/Cabecalho";
import Moldura from "@/components/Moldura";
import { CENARIOS, CONTATOS_PADRAO, LOCOMOCAO, situacaoRevisao, type DadosContingencia } from "@/lib/contingencia";
import { exigirPerfil } from "@/lib/sessao";
import { podeIndicadores } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { diaLocal } from "@/lib/tarefas";

const SIT = {
  sem: { cor: "bg-rose-100 text-rose-800", texto: "Modelo padrão, ainda não revisado pela RT" },
  vencida: { cor: "bg-rose-100 text-rose-800", texto: "Revisão vencida" },
  vencendo: { cor: "bg-amber-100 text-amber-900", texto: "Revisão vence em menos de 30 dias" },
  em_dia: { cor: "bg-teal-100 text-teal-800", texto: "Revisão em dia" },
};
const dataBr = (d: string | null | undefined) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "—");

/** Plano de Contingência para Emergências: toda a equipe vê; RT e admin editam. */
export default async function Contingencia({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil();
  const pode = podeIndicadores(perfil);
  const sp = await searchParams;
  const hoje = diaLocal(new Date());
  const sb = await supabaseServidor();
  const [{ data: plano }, { data: lista }, { data: inst }] = await Promise.all([
    sb.from("plano_contingencia").select("*, autor:perfis!plano_contingencia_atualizado_por_fkey(nome)").maybeSingle(),
    sb.rpc("lista_evacuacao"),
    sb.from("config_instituicao").select("nome, cnpj, endereco, telefone, responsavel_tecnico").maybeSingle(),
  ]);
  const d = (plano?.dados ?? {}) as DadosContingencia;
  const contatos = d.contatos?.length ? d.contatos : CONTATOS_PADRAO;
  const evac = (lista ?? []) as { residente_id: string; nome: string; quarto: string | null; grau: number | null; locomocao: string }[];
  const sit = SIT[situacaoRevisao(plano?.proxima_revisao ?? null, hoje)];
  const precisamAjuda = evac.filter((r) => ["acamado", "cadeira", "ajuda"].includes(r.locomocao)).length;

  return (
    <Moldura perfil={perfil} atual="/contingencia">
      <main className="mx-auto max-w-4xl space-y-4 p-4 pb-16 print:max-w-none print:p-0">
        <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
          <div>
            <h1 className="text-2xl font-bold">Plano de contingência</h1>
            <p className="text-slate-600">O que fazer em cada emergência, telefones e ordem de saída dos residentes.</p>
            <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${sit.cor}`}>{sit.texto}</span>
          </div>
          <div className="flex gap-2">
            {pode && <Link href="/contingencia/editar" className="botao-secundario">{plano ? "Editar" : "Revisar e salvar"}</Link>}
            <BotaoImprimir />
          </div>
        </div>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <section className="grid grid-cols-2 gap-2 sm:grid-cols-4 print:hidden">
          {contatos.slice(0, 4).map((c) => (
            <a key={c.nome} href={c.telefone ? `tel:${c.telefone.replace(/\D/g, "")}` : undefined} className="cartao text-center hover:border-teal-600">
              <span className="block text-2xl font-bold text-rose-700">{c.telefone || "—"}</span>
              <span className="text-sm">{c.nome}</span>
            </a>
          ))}
        </section>

        <article className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-900 print:rounded-none print:border-0 print:p-0">
          <Cabecalho
            inst={inst}
            titulo="Plano de contingência para emergências"
            sub={`Versão ${plano?.versao ?? "modelo"} · Revisado em ${dataBr(plano?.revisado_em)} · Próxima revisão ${dataBr(plano?.proxima_revisao)}`}
          />
          <div className="grid gap-1 text-xs sm:grid-cols-2 print:grid-cols-2">
            <p><b>Endereço:</b> {inst?.endereco || "—"}</p>
            <p><b>Telefone da ILPI:</b> {inst?.telefone || "—"}</p>
            <p><b>Coordenador da emergência:</b> {d.coordenador || "—"}</p>
            <p><b>Substituto:</b> {d.substituto || "—"}</p>
            <p><b>Ponto de encontro:</b> {d.ponto_encontro || "—"}</p>
            <p><b>Abrigo provisório:</b> {d.abrigo || "—"}</p>
            <p><b>Último simulado:</b> {dataBr(plano?.simulado_em)}</p>
            <p><b>Residentes que precisam de ajuda para sair:</b> {precisamAjuda} de {evac.length}</p>
          </div>

          <section className="space-y-2 break-inside-avoid-page">
            <h2 className="border-b border-slate-300 pb-1 text-base font-bold">Telefones de emergência</h2>
            <div className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-3 print:grid-cols-3">
              {contatos.map((c) => (
                <p key={c.nome}>
                  <b>{c.nome}:</b> {c.telefone || "________________"}
                </p>
              ))}
            </div>
          </section>

          {d.recursos && (
            <section className="space-y-1">
              <h2 className="border-b border-slate-300 pb-1 text-base font-bold">Recursos da casa</h2>
              <p className="whitespace-pre-line text-xs">{d.recursos}</p>
            </section>
          )}

          {CENARIOS.map((c) => (
            <section key={c.id} className="space-y-1 break-inside-avoid-page">
              <h2 className="border-b border-slate-300 pb-1 text-base font-bold">{c.nome}</h2>
              <p className="whitespace-pre-line text-xs leading-relaxed">{d.cenarios?.[c.id]?.acoes ?? c.acoes}</p>
              {d.cenarios?.[c.id]?.responsavel && <p className="text-xs"><b>Responsável:</b> {d.cenarios[c.id].responsavel}</p>}
            </section>
          ))}
          {d.outros_cenarios && (
            <section className="space-y-1">
              <h2 className="border-b border-slate-300 pb-1 text-base font-bold">Outras situações</h2>
              <p className="whitespace-pre-line text-xs">{d.outros_cenarios}</p>
            </section>
          )}

          <section className="space-y-2 break-before-page">
            <h2 className="border-b border-slate-300 pb-1 text-base font-bold">Lista de evacuação (posição em {dataBr(hoje)})</h2>
            <p className="text-xs text-slate-600">Ordem de saída: acamados, cadeirantes e quem anda com ajuda primeiro. Confira nome a nome no ponto de encontro.</p>
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-200">
                  {["#", "Residente", "Quarto", "Grau", "Como retirar", "Conferido"].map((c) => (
                    <th key={c} className="border border-slate-300 px-1.5 py-1 font-semibold">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {evac.map((r, i) => (
                  <tr key={r.residente_id}>
                    <td className="border border-slate-300 px-1.5 py-1">{i + 1}</td>
                    <td className="border border-slate-300 px-1.5 py-1">{r.nome}</td>
                    <td className="border border-slate-300 px-1.5 py-1">{r.quarto ?? "—"}</td>
                    <td className="border border-slate-300 px-1.5 py-1">{r.grau ? ["I", "II", "III"][r.grau - 1] : "—"}</td>
                    <td className="border border-slate-300 px-1.5 py-1">{LOCOMOCAO[r.locomocao] ?? LOCOMOCAO[""]}</td>
                    <td className="w-20 border border-slate-300 px-1.5 py-1"></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <p className="text-xs text-slate-600">
            Base: RDC ANVISA nº 502/2021 (segurança dos residentes e serviço de remoção, art. 43) e NT 17 do Corpo de Bombeiros de Goiás (brigada de incêndio e
            emergência). Revisar todo ano, depois de cada emergência real e quando mudar a planta da casa.
          </p>
          <div className="grid grid-cols-2 gap-8 pt-8 text-center text-xs">
            <p className="border-t border-slate-500 pt-1">{inst?.responsavel_tecnico || "Responsável técnico(a)"}</p>
            <p className="border-t border-slate-500 pt-1">Dirigente da instituição</p>
          </div>
        </article>
      </main>
    </Moldura>
  );
}
