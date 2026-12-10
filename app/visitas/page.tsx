import Link from "next/link";
import Avisos from "@/components/Avisos";
import CopiarTexto from "@/components/CopiarTexto";
import Moldura from "@/components/Moldura";
import { horariosDoDia, NOMES_STATUS_VISITA, textoHorariosLivres } from "@/lib/agenda";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { diaLocal, horaLocal, limitesDoDia, primeiraMaiuscula } from "@/lib/tarefas";
import { agendarVisita, mudarStatusVisita, presencaVisita } from "../agenda/acoes";
import { lerConfig } from "../agenda/dados";
import { linkWhatsApp } from "@/lib/estoque";
import { textoVisita } from "@/lib/familia";

interface Visita {
  id: string;
  visitante_nome: string;
  parentesco: string | null;
  telefone: string | null;
  qtd_pessoas: number;
  inicio: string;
  fim: string;
  status: string;
  observacoes: string | null;
  chegada_em: string | null;
  saida_em: string | null;
  residente: { nome: string; quarto: string | null } | null;
}

function somarDias(dia: string, n: number) {
  return diaLocal(new Date(new Date(`${dia}T12:00:00-03:00`).getTime() + n * 86_400_000));
}

export default async function Visitas({
  searchParams,
}: {
  searchParams: Promise<{ dia?: string; aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil(GESTORES);
  const sp = await searchParams;
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia! : diaLocal(new Date());
  const { inicio, fim } = limitesDoDia(dia);
  const sb = await supabaseServidor();
  const [cfg, { data: vis }, { data: residentes }, { data: areas }, { data: equipe }, { data: inst }] = await Promise.all([
    lerConfig(),
    sb
      .from("visitas")
      .select("*, residente:residentes(nome, quarto)")
      .gte("inicio", inicio)
      .lt("inicio", fim)
      .order("inicio"),
    sb.from("residentes").select("id, nome, quarto").eq("ativo", true).order("nome"),
    sb.from("areas").select("id, nome").eq("ativa", true).order("nome"),
    sb.from("perfis").select("id, nome, papel").eq("ativo", true).neq("papel", "admin").order("nome"),
    sb.from("config_instituicao").select("nome").maybeSingle(),
  ]);
  const areaPadrao = (areas ?? []).find((a) => a.id === cfg.area_preparo_visita_id)?.nome;
  const supervisores = (equipe ?? []).filter((p) => p.papel === "supervisor");
  const cuidadores = (equipe ?? []).filter((p) => p.papel !== "supervisor");
  const visitas = (vis ?? []) as Visita[];
  const horarios = horariosDoDia(cfg, dia, visitas);
  const voltar = `/visitas?dia=${dia}`;
  const dataLonga = primeiraMaiuscula(
    new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "numeric", month: "long" }).format(
      new Date(`${dia}T12:00:00-03:00`),
    ),
  );

  return (
    <Moldura perfil={perfil} atual="/visitas">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold">Visitas</h1>
          <div className="flex items-center gap-2">
            <Link className="botao-secundario !min-h-10 !px-3" href={`/visitas?dia=${somarDias(dia, -1)}`}>
              ‹
            </Link>
            <form className="flex gap-2">
              <input type="date" name="dia" defaultValue={dia} className="campo" />
              <button className="botao-secundario !min-h-10 !px-3">Ir</button>
            </form>
            <Link className="botao-secundario !min-h-10 !px-3" href={`/visitas?dia=${somarDias(dia, 1)}`}>
              ›
            </Link>
          </div>
        </div>
        <p className="text-slate-600">{dataLonga}</p>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <section className="cartao space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">Horários do dia</h2>
            {horarios.length > 0 && <CopiarTexto texto={textoHorariosLivres(dia, horarios)} />}
          </div>
          {horarios.length === 0 ? (
            <p className="text-slate-600">Não há visitas neste dia da semana (veja Configurações).</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {horarios.map((h) => (
                <span
                  key={h.hora}
                  className={`rounded-lg px-3 py-1.5 text-sm font-semibold tabular-nums ${
                    h.livre ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-500 line-through"
                  }`}
                  title={`${h.ocupadas} de ${cfg.visita_max_simultaneas} ocupada(s)`}
                >
                  {h.hora}
                </span>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-500">
            Verde: livre. Riscado: já tem {cfg.visita_max_simultaneas === 1 ? "1 visita" : `${cfg.visita_max_simultaneas} visitas`} no horário. O botão copia os horários
            livres para colar na conversa com a família.
          </p>
        </section>

        <details className="cartao" open={visitas.length === 0 || undefined}>
          <summary className="cursor-pointer font-semibold">Agendar visita neste dia</summary>
          <form action={agendarVisita} className="mt-4 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="dia" value={dia} />
            <label>
              <span className="rotulo">Residente</span>
              <select name="residente_id" className="campo" required>
                <option value="">Escolha</option>
                {(residentes ?? []).map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nome}
                    {r.quarto ? ` (Q${r.quarto})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="rotulo">Horário</span>
              <select name="hora" className="campo" required>
                <option value="">Escolha</option>
                {horarios.map((h) => (
                  <option key={h.hora} value={h.hora}>
                    {h.hora}
                    {h.livre ? "" : " (lotado)"}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="rotulo">Nome do visitante</span>
              <input name="visitante_nome" className="campo" required />
            </label>
            <label>
              <span className="rotulo">Parentesco</span>
              <input name="parentesco" className="campo" placeholder="Filha, neto, amigo..." />
            </label>
            <label>
              <span className="rotulo">Telefone</span>
              <input name="telefone" type="tel" className="campo" />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label>
                <span className="rotulo">Pessoas</span>
                <input name="qtd_pessoas" type="number" min={1} max={20} defaultValue={1} className="campo" />
              </label>
              <label>
                <span className="rotulo">Duração (min)</span>
                <input
                  name="duracao_min"
                  type="number"
                  min={15}
                  step={15}
                  defaultValue={cfg.visita_duracao_min}
                  className="campo"
                />
              </label>
            </div>
            <label className="sm:col-span-2">
              <span className="rotulo">Observações</span>
              <input name="observacoes" className="campo" />
            </label>
            <label className="sm:col-span-2">
              <span className="rotulo">Quem prepara o residente (tarefa 15 min antes, com alerta no celular)</span>
              <select name="preparo" className="campo" defaultValue="padrao">
                <option value="padrao">{areaPadrao ? `Padrão: grupo ${areaPadrao}` : "Padrão das configurações"}</option>
                {(areas ?? []).length > 0 && (
                  <optgroup label="Grupo / área">
                    {(areas ?? []).map((a) => (
                      <option key={a.id} value={`area:${a.id}`}>
                        {a.nome}
                      </option>
                    ))}
                  </optgroup>
                )}
                {supervisores.length > 0 && (
                  <optgroup label="Supervisor">
                    {supervisores.map((p) => (
                      <option key={p.id} value={`pessoa:${p.id}`}>
                        {p.nome}
                      </option>
                    ))}
                  </optgroup>
                )}
                {cuidadores.length > 0 && (
                  <optgroup label="Cuidador específico">
                    {cuidadores.map((p) => (
                      <option key={p.id} value={`pessoa:${p.id}`}>
                        {p.nome}
                      </option>
                    ))}
                  </optgroup>
                )}
                <option value="nenhum">Não criar tarefa de preparo</option>
              </select>
            </label>
            <label className="flex items-center gap-2 sm:col-span-2">
              <input type="checkbox" name="forcar" className="h-5 w-5" />
              <span className="text-sm">Agendar mesmo se o horário estiver lotado</span>
            </label>
            <button className="botao sm:col-span-2">Agendar</button>
          </form>
        </details>

        <section className="space-y-2">
          <h2 className="font-bold">Visitas do dia ({visitas.filter((v) => v.status !== "cancelada").length})</h2>
          {visitas.length === 0 && <p className="text-slate-600">Nenhuma visita agendada.</p>}
          {visitas.map((v) => (
            <article key={v.id} className={`cartao space-y-2 ${v.status === "cancelada" ? "opacity-50" : ""}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold">
                  <span className="tabular-nums">
                    {horaLocal(v.inicio)}–{horaLocal(v.fim)}
                  </span>{" "}
                  · {v.residente?.nome}
                </p>
                <span className="text-sm text-slate-600">{NOMES_STATUS_VISITA[v.status]}</span>
              </div>
              <p className="text-sm text-slate-700">
                {v.visitante_nome}
                {v.parentesco && ` (${v.parentesco})`}
                {v.qtd_pessoas > 1 && ` + ${v.qtd_pessoas - 1}`}
                {v.telefone && ` · ${v.telefone}`}
              </p>
              {v.observacoes && <p className="text-sm text-slate-600">{v.observacoes}</p>}
              {(v.chegada_em || v.saida_em) && (
                <p className="text-sm text-slate-600">
                  {v.chegada_em && `Chegou ${horaLocal(v.chegada_em)}`}
                  {v.saida_em && ` · Saiu ${horaLocal(v.saida_em)}`}
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                {v.status === "agendada" && v.telefone && linkWhatsApp(v.telefone, "") && (
                  <a
                    href={linkWhatsApp(v.telefone, textoVisita({ instituicao: inst?.nome ?? "ILPI", residente: v.residente?.nome ?? "", destinatario: v.visitante_nome, dia: dia.split("-").reverse().slice(0, 2).join("/"), hora: horaLocal(v.inicio) }))!}
                    target="_blank"
                    rel="noopener"
                    className="botao-secundario !min-h-10"
                  >
                    Confirmar no WhatsApp
                  </a>
                )}
                {v.status === "agendada" && (
                  <form action={presencaVisita}>
                    <input type="hidden" name="id" value={v.id} />
                    <input type="hidden" name="evento" value="chegada" />
                    <input type="hidden" name="voltar" value={voltar} />
                    <button className="botao !min-h-10">Chegou</button>
                  </form>
                )}
                {v.chegada_em && !v.saida_em && (
                  <form action={presencaVisita}>
                    <input type="hidden" name="id" value={v.id} />
                    <input type="hidden" name="evento" value="saida" />
                    <input type="hidden" name="voltar" value={voltar} />
                    <button className="botao-secundario !min-h-10">Saiu</button>
                  </form>
                )}
                {v.status === "agendada" && (
                  <div className="ml-auto flex items-center gap-1">
                    {(["faltou", "cancelada"] as const).map((s) => (
                      <form key={s} action={mudarStatusVisita}>
                        <input type="hidden" name="id" value={v.id} />
                        <input type="hidden" name="status" value={s} />
                        <input type="hidden" name="voltar" value={voltar} />
                        <button className="min-h-11 rounded-lg px-3 text-sm font-medium text-slate-600 underline-offset-2 hover:underline active:bg-slate-100">
                          {s === "faltou" ? "Não veio" : "Cancelar"}
                        </button>
                      </form>
                    ))}
                  </div>
                )}
              </div>
            </article>
          ))}
        </section>
      </main>
    </Moldura>
  );
}
