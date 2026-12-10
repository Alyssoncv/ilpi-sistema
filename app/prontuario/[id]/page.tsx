import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import RegistrarSaude from "@/components/prontuario/RegistrarSaude";
import { acessoMedicacao, exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha, veProntuario } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { SINAIS, type Faixas, type TipoSinal } from "@/lib/prontuario";
import { NOMES_RESULTADO, type ResultadoDose } from "@/lib/medicacao";
import { dataHoraLocal } from "@/lib/tarefas";
import { NOMES_TIPO_CONSULTA } from "@/lib/agenda";
import { NOMES_CLASSIFICACAO, pontos, proximaMan, type Classificacao } from "@/lib/nutricao";
import { salvarFaixas } from "../acoes";

interface Sinal {
  id: string;
  medido_em: string;
  pa_sistolica: number | null;
  pa_diastolica: number | null;
  fc: number | null;
  spo2: number | null;
  temperatura: number | null;
  glicemia: number | null;
  observacao: string | null;
  fora_faixa: string[];
  autor: { nome: string } | null;
}

interface Registro {
  id: string;
  tipo: "evolucao" | "intercorrencia";
  categoria: string | null;
  texto: string;
  ocorrido_em: string;
  complementa_id: string | null;
  autor: { nome: string } | null;
}

type Evento =
  | { quando: string; tipo: "registro"; r: Registro; complementos: Registro[] }
  | { quando: string; tipo: "dose"; texto: string }
  | { quando: string; tipo: "consulta"; texto: string; href: string };

export default async function ProntuarioResidente({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string; dias?: string; complementar?: string }>;
}) {
  const perfil = await exigirPerfil();
  if (!veProntuario(perfil)) redirect("/prontuario");
  const acesso = acessoMedicacao(perfil);
  const { id } = await params;
  const sp = await searchParams;
  const dias = sp.dias === "365" ? 365 : sp.dias === "90" ? 90 : 30;
  const desde = new Date(Date.now() - dias * 86_400_000).toISOString();
  const sb = await supabaseServidor();

  const [{ data: residente }, { data: sinaisBrutos }, { data: regs }, { data: faixasBrutas }, { data: doses }, { data: consultas }, { data: remedios }, { data: mans }, { data: notasNutri }] =
    await Promise.all([
      sb.from("residentes").select("*").eq("id", id).maybeSingle(),
      sb
        .from("sinais_vitais")
        .select("*, autor:perfis!sinais_vitais_registrado_por_fkey(nome)")
        .eq("residente_id", id)
        .gte("medido_em", desde)
        .order("medido_em", { ascending: false })
        .limit(60),
      sb
        .from("registros_prontuario")
        .select("*, autor:perfis!registros_prontuario_registrado_por_fkey(nome)")
        .eq("residente_id", id)
        .gte("ocorrido_em", desde)
        .order("ocorrido_em", { ascending: false }),
      sb.from("faixas_sinais").select("tipo, minimo, maximo").eq("residente_id", id),
      sb
        .from("administracoes")
        .select("id, resultado, motivo, administrado_em, previsto_em, prescricao:prescricoes(medicamento, dose), autor:perfis(nome)")
        .eq("residente_id", id)
        .gte("administrado_em", desde)
        .or("resultado.neq.dado,previsto_em.is.null"),
      sb.from("consultas").select("id, data_hora, tipo, descricao, status").eq("residente_id", id).gte("data_hora", desde).order("data_hora"),
      sb.from("prescricoes").select("medicamento, apresentacao, dose, horarios, se_necessario").eq("residente_id", id).eq("status", "ativa"),
      sb.from("avaliacoes_man").select("avaliado_em, classificacao, pontos_triagem, pontos_total, criado_em").eq("residente_id", id).order("avaliado_em", { ascending: false }),
      sb.from("nutricao_registros").select("id, tipo, texto, criado_em").eq("residente_id", id).gte("criado_em", desde),
    ]);
  if (!residente) notFound();

  const faixas: Faixas = {};
  for (const f of faixasBrutas ?? []) faixas[f.tipo as TipoSinal] = { minimo: f.minimo, maximo: f.maximo };
  const sinais = (sinaisBrutos ?? []) as unknown as Sinal[];
  const registros = (regs ?? []) as unknown as Registro[];
  const complementosDe = new Map<string, Registro[]>();
  for (const r of registros) if (r.complementa_id) complementosDe.set(r.complementa_id, [...(complementosDe.get(r.complementa_id) ?? []), r]);

  const eventos: Evento[] = [
    ...registros
      .filter((r) => !r.complementa_id)
      .map((r) => ({ quando: r.ocorrido_em, tipo: "registro" as const, r, complementos: (complementosDe.get(r.id) ?? []).reverse() })),
    ...((doses ?? []) as unknown as { id: string; resultado: ResultadoDose; motivo: string | null; administrado_em: string; previsto_em: string | null; prescricao: { medicamento: string; dose: string } | null; autor: { nome: string } | null }[]).map(
      (d) => ({
        quando: d.administrado_em,
        tipo: "dose" as const,
        texto: `${d.previsto_em ? NOMES_RESULTADO[d.resultado] : "Se necessário: dado"} · ${d.prescricao?.medicamento} (${d.prescricao?.dose})${d.motivo ? ` · ${d.motivo}` : ""}${d.autor ? ` · ${d.autor.nome}` : ""}`,
      }),
    ),
    ...(consultas ?? []).map((c) => ({
      quando: c.data_hora as string,
      tipo: "consulta" as const,
      texto: `${NOMES_TIPO_CONSULTA[c.tipo] ?? "Consulta"}: ${c.descricao}${c.status === "cancelada" ? " (cancelada)" : ""}`,
      href: `/consultas/${c.id}`,
    })),
    ...(mans ?? [])
      .filter((m) => m.criado_em >= desde)
      .map((m) => ({
        quando: m.criado_em as string,
        tipo: "consulta" as const,
        texto: `MAN: ${NOMES_CLASSIFICACAO[m.classificacao as Classificacao]} (${m.pontos_total !== null ? `${pontos(m.pontos_total)} de 30` : `triagem ${pontos(m.pontos_triagem)} de 14`})`,
        href: `/nutricao/${id}`,
      })),
    ...(notasNutri ?? []).map((n) => ({
      quando: n.criado_em as string,
      tipo: "consulta" as const,
      texto: `Nutrição (${n.tipo === "estado" ? "estado do idoso" : "observação"}): ${String(n.texto).slice(0, 140)}`,
      href: `/nutricao/${id}`,
    })),
  ].sort((a, b) => b.quando.localeCompare(a.quando));

  const complementar = sp.complementar ? registros.find((r) => r.id === sp.complementar) : undefined;
  const valorSinal = (s: Sinal, t: TipoSinal) => {
    if (t === "pa_sistolica") return s.pa_sistolica !== null ? `${s.pa_sistolica}x${s.pa_diastolica}` : "";
    const v = s[t as keyof Sinal];
    return v === null || v === undefined ? "" : String(v).replace(".", ",");
  };
  const fora = (s: Sinal, t: TipoSinal) => s.fora_faixa.includes(t) || (t === "pa_sistolica" && s.fora_faixa.includes("pa_diastolica"));
  const colunas = SINAIS.filter((s) => s.tipo !== "pa_diastolica");

  return (
    <Moldura perfil={perfil} atual="/prontuario">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <Link href="/prontuario" className="text-sm font-semibold text-teal-800">
          ← Saúde
        </Link>
        <header className="space-y-1">
          <h1 className="text-2xl font-bold">{residente.nome}</h1>
          <p className="text-slate-600">
            {[residente.quarto && `Quarto ${residente.quarto}`, residente.grau_dependencia && `Grau de dependência ${residente.grau_dependencia}`]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className={`font-semibold ${residente.alergias ? "text-rose-700" : "text-slate-500"}`}>
            {residente.alergias ? `Alergias: ${residente.alergias}` : "Nenhuma alergia cadastrada"}
          </p>
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <section className="cartao grid gap-2 text-sm sm:grid-cols-2">
          <p>
            <span className="text-slate-500">Diagnósticos:</span> {residente.diagnosticos || "não informado"}
          </p>
          <p>
            <span className="text-slate-500">Plano de saúde:</span> {residente.plano_saude || "não informado"}
            {residente.cartao_sus && ` · SUS ${residente.cartao_sus}`}
          </p>
          <p>
            <span className="text-slate-500">Responsável:</span> {residente.responsavel_nome || "não informado"}
            {residente.responsavel_telefone && ` · ${residente.responsavel_telefone}`}
          </p>
          <p>
            <span className="text-slate-500">Remédios em uso:</span>{" "}
            {(remedios ?? []).length
              ? (remedios ?? [])
                  .map((m) => `${m.medicamento}${m.apresentacao ? ` ${m.apresentacao}` : ""} (${m.se_necessario ? "se necessário" : (m.horarios as string[]).map((h) => h.slice(0, 5)).join(", ")})`)
                  .join("; ")
              : "nenhum"}{" "}
            {acesso.ver && (
              <Link href={`/receitas/${id}`} className="text-teal-800 underline">
                receitas
              </Link>
            )}
          </p>
          <p className="sm:col-span-2">
            <span className="text-slate-500">Nutrição:</span>{" "}
            {[
              mans?.[0]
                ? `${NOMES_CLASSIFICACAO[mans[0].classificacao as Classificacao]} na MAN de ${String(mans[0].avaliado_em).split("-").reverse().join("/")} (próxima ${proximaMan(mans[0].avaliado_em).split("-").reverse().join("/")})`
                : "sem MAN",
              residente.dieta_pastosa && "dieta pastosa",
              residente.ajuda_alimentar && "precisa de ajuda para comer",
            ]
              .filter(Boolean)
              .join(" · ")}{" "}
            <Link href={`/nutricao/${id}`} className="text-teal-800 underline">
              nutrição
            </Link>
          </p>
          <div className="flex flex-wrap gap-2 pt-1 sm:col-span-2">
            {podeEditarFicha(perfil) && (
              <>
                <Link href={`/prontuario/${id}/ficha`} className="botao-secundario">
                  Ficha de admissão
                </Link>
                <Link href={`/prontuario/${id}/pia`} className="botao-secundario">
                  PIA
                </Link>
              </>
            )}
            <Link href={`/prontuario/${id}/dependencia`} className="botao-secundario">
              Grau de dependência
            </Link>
            <Link href={`/prontuario/${id}/morse`} className="botao-secundario">
              Risco de queda
            </Link>
            <Link href={`/prontuario/${id}/braden`} className="botao-secundario">
              Risco de lesão por pressão
            </Link>
            <Link href={`/vacinas/${id}`} className="botao-secundario">
              Vacinas
            </Link>
            {perfil.papel === "admin" && (
              <Link href={`/admin/residentes/${id}`} className="botao-secundario">
                Editar cadastro
              </Link>
            )}
          </div>
        </section>

        <section className="cartao">
          <h2 className="mb-3 font-bold">{complementar ? "Complementar anotação" : "Novo registro"}</h2>
          <RegistrarSaude
            key={complementar?.id ?? "novo"}
            perfilId={perfil.id}
            residentes={[{ id, nome: residente.nome, quarto: residente.quarto }]}
            residenteFixo={id}
            faixas={{ [id]: faixas }}
            complementa={complementar ? { id: complementar.id, resumo: complementar.texto.slice(0, 120) } : undefined}
          />
          {complementar && (
            <Link href={`/prontuario/${id}`} className="mt-2 block text-sm text-slate-600 underline">
              Cancelar complemento
            </Link>
          )}
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold">Sinais vitais</h2>
          {sinais.length === 0 ? (
            <p className="text-slate-600">Nenhum registro nos últimos {dias} dias.</p>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="p-2">Quando</th>
                    {colunas.map((c) => (
                      <th key={c.tipo} className="p-2">
                        {c.tipo === "pa_sistolica" ? "PA" : c.curto}
                      </th>
                    ))}
                    <th className="p-2">Por</th>
                  </tr>
                </thead>
                <tbody>
                  {sinais.map((s) => (
                    <tr key={s.id} className="border-t border-slate-100 align-top">
                      <td className="whitespace-nowrap p-2 tabular-nums">{dataHoraLocal(s.medido_em)}</td>
                      {colunas.map((c) => (
                        <td key={c.tipo} className={`p-2 tabular-nums ${fora(s, c.tipo) ? "font-bold text-rose-700" : ""}`}>
                          {valorSinal(s, c.tipo)}
                        </td>
                      ))}
                      <td className="p-2 text-slate-500">
                        {s.autor?.nome}
                        {s.observacao && <span className="block">{s.observacao}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {acesso.aprovar && (
          <details className="cartao">
            <summary className="cursor-pointer font-semibold">Faixas de alerta deste residente</summary>
            <form action={salvarFaixas} className="mt-3 space-y-2">
              <input type="hidden" name="residente_id" value={id} />
              <p className="text-sm text-slate-600">Fora destas faixas, o sinal aparece em vermelho e a enfermeira e o supervisor recebem alerta. Vazio: usa a faixa padrão.</p>
              {SINAIS.map((s) => (
                <div key={s.tipo} className="grid grid-cols-[1fr_5rem_5rem] items-center gap-2">
                  <span className="text-sm">
                    {s.nome} <span className="text-slate-500">({s.unidade})</span>
                  </span>
                  <input name={`${s.tipo}_min`} className="campo !py-1.5" inputMode="decimal" defaultValue={faixas[s.tipo]?.minimo ?? ""} placeholder={String(s.padrao[0])} aria-label={`${s.nome} mínimo`} />
                  <input name={`${s.tipo}_max`} className="campo !py-1.5" inputMode="decimal" defaultValue={faixas[s.tipo]?.maximo ?? ""} placeholder={String(s.padrao[1])} aria-label={`${s.nome} máximo`} />
                </div>
              ))}
              <button className="botao-secundario w-full">Salvar faixas</button>
            </form>
          </details>
        )}

        <section className="space-y-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">Histórico ({dias} dias)</h2>
            <div className="flex gap-3 text-sm">
              {[30, 90, 365].map((d) => (
                <Link key={d} href={`/prontuario/${id}?dias=${d}`} className={d === dias ? "font-semibold" : "text-teal-800 underline"}>
                  {d === 365 ? "1 ano" : `${d} dias`}
                </Link>
              ))}
            </div>
          </div>
          {eventos.length === 0 && <p className="text-slate-600">Nada registrado no período.</p>}
          {eventos.map((e, i) =>
            e.tipo === "registro" ? (
              <article key={e.r.id} className={`cartao space-y-1 border-l-4 ${e.r.tipo === "intercorrencia" ? "border-l-amber-500" : "border-l-slate-300"}`}>
                <p className="text-sm text-slate-500">
                  {dataHoraLocal(e.r.ocorrido_em)} · {e.r.tipo === "intercorrencia" ? `Intercorrência${e.r.categoria ? `: ${e.r.categoria}` : ""}` : "Evolução"} · {e.r.autor?.nome}
                </p>
                <p className="whitespace-pre-line">{e.r.texto}</p>
                {e.complementos.map((c) => (
                  <p key={c.id} className="ml-3 border-l-2 border-slate-200 pl-3 text-sm">
                    <span className="text-slate-500">
                      Complemento {dataHoraLocal(c.ocorrido_em)} · {c.autor?.nome}:
                    </span>{" "}
                    {c.texto}
                  </p>
                ))}
                <Link href={`/prontuario/${id}?complementar=${e.r.id}`} className="inline-block min-h-8 text-sm text-teal-800 underline">
                  Complementar
                </Link>
              </article>
            ) : e.tipo === "dose" ? (
              <p key={`d${i}`} className="px-1 text-sm text-slate-600">
                <span className="tabular-nums">{dataHoraLocal(e.quando)}</span> · Medicação: {e.texto}
              </p>
            ) : (
              <p key={`c${i}`} className="px-1 text-sm">
                <span className="tabular-nums text-slate-600">{dataHoraLocal(e.quando)}</span> ·{" "}
                <Link href={e.href} className="text-teal-800 underline">
                  {e.texto}
                </Link>
              </p>
            ),
          )}
        </section>
      </main>
    </Moldura>
  );
}
