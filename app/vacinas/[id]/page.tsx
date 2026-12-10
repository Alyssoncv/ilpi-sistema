import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha, veProntuario } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { COR_STATUS, NOMES_SITUACAO, NOMES_STATUS, statusVacina, VACINAS, type RegistroVacina, type Situacao } from "@/lib/vacinas";
import { diaLocal } from "@/lib/tarefas";
import { apagarVacina, conferirCaderneta, registrarVacina } from "../acoes";


interface Registro extends RegistroVacina {
  id: string;
  outra_nome: string | null;
  dose: string | null;
  lote: string | null;
  local: string | null;
  observacao: string | null;
  registrado_por: string;
  criado_em: string;
  autor: { nome: string } | null;
}

export default async function CarteiraVacinas({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil();
  if (!veProntuario(perfil) && !podeEditarFicha(perfil)) redirect("/");
  const pode = podeEditarFicha(perfil);
  const { id } = await params;
  const sp = await searchParams;
  const hoje = diaLocal(new Date());
  const sb = await supabaseServidor();
  const [{ data: r }, { data }, { data: cad }] = await Promise.all([
    sb.from("residentes").select("id, nome, quarto, data_nascimento").eq("id", id).maybeSingle(),
    sb.from("vacinas_registros").select("*, autor:perfis!vacinas_registros_registrado_por_fkey(nome)").eq("residente_id", id).order("data", { ascending: false }),
    sb.from("vacinas_caderneta").select("conferida_em").eq("residente_id", id).maybeSingle(),
  ]);
  if (!r) notFound();
  const regs = (data ?? []) as unknown as Registro[];
  const dataBr = (d: string) => d.split("-").reverse().join("/");

  return (
    <Moldura perfil={perfil} atual="/vacinas">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href="/vacinas" className="text-sm font-semibold text-teal-800">
          ← Vacinação
        </Link>
        <h1 className="text-2xl font-bold">Vacinas: {r.nome}</h1>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <section className="cartao grid gap-2 sm:grid-cols-2">
          {VACINAS.filter((v) => v.id !== "outra").map((v) => {
            const s = statusVacina(v.id, regs, hoje);
            return (
              <p key={v.id} className="flex items-center justify-between gap-2 text-sm">
                <span>{v.nome}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${COR_STATUS[s.status]}`}>
                  {NOMES_STATUS[s.status]}
                  {s.data && ` · ${dataBr(s.data)}`}
                </span>
              </p>
            );
          })}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-sm sm:col-span-2">
            <span>Caderneta conferida: {cad ? dataBr(cad.conferida_em) : <span className="font-semibold text-rose-700">nunca</span>}</span>
            {pode && (
              <form action={conferirCaderneta}>
                <input type="hidden" name="residente_id" value={id} />
                <button className="botao-secundario">Conferi hoje</button>
              </form>
            )}
          </div>
        </section>
        <p className="text-xs text-slate-500">Esquema, doses e intervalos: confirme sempre na UBS e no calendário do PNI para a pessoa idosa.</p>

        {pode && (
          <form action={registrarVacina} className="cartao grid gap-3 sm:grid-cols-2">
            <h2 className="text-lg font-bold sm:col-span-2">Registrar</h2>
            <input type="hidden" name="residente_id" value={id} />
            <label>
              <span className="rotulo">Vacina</span>
              <select name="vacina" className="campo" required defaultValue="">
                <option value="" disabled>
                  Escolha
                </option>
                {VACINAS.map((v) => (
                  <option key={v.id} value={v.id}>{v.nome}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="rotulo">Nome (se for outra)</span>
              <input name="outra_nome" className="campo" placeholder="Ex.: herpes-zóster" />
            </label>
            <label>
              <span className="rotulo">Situação</span>
              <select name="situacao" className="campo" defaultValue="aplicada">
                {(Object.keys(NOMES_SITUACAO) as Situacao[]).map((s) => (
                  <option key={s} value={s}>{NOMES_SITUACAO[s]}</option>
                ))}
              </select>
            </label>
            <label>
              <span className="rotulo">Data</span>
              <input type="date" name="data" className="campo" defaultValue={hoje} max={hoje} required />
            </label>
            <label>
              <span className="rotulo">Dose</span>
              <input name="dose" className="campo" placeholder="Ex.: 1ª dose, reforço, anual" />
            </label>
            <label>
              <span className="rotulo">Lote</span>
              <input name="lote" className="campo" />
            </label>
            <label>
              <span className="rotulo">Local</span>
              <input name="local" className="campo" placeholder="Ex.: UBS do bairro, campanha na ILPI" />
            </label>
            <label>
              <span className="rotulo">Observação (motivo da recusa ou contraindicação)</span>
              <input name="observacao" className="campo" />
            </label>
            <button className="botao sm:col-span-2 sm:justify-self-start">Salvar</button>
          </form>
        )}

        <h2 className="pt-2 text-lg font-bold">Histórico</h2>
        {regs.length === 0 && <p className="cartao text-slate-600">Nenhuma vacina registrada.</p>}
        {regs.map((x) => (
          <article key={x.id} className="cartao flex flex-wrap items-start justify-between gap-2 text-sm">
            <div>
              <p className="font-bold">
                {x.vacina === "outra" ? x.outra_nome : VACINAS.find((v) => v.id === x.vacina)?.nome} · {dataBr(x.data)}
                {x.situacao !== "aplicada" && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">{NOMES_SITUACAO[x.situacao]}</span>}
              </p>
              <p className="text-slate-600">{[x.dose, x.lote && `lote ${x.lote}`, x.local, x.observacao].filter(Boolean).join(" · ")}</p>
              <p className="text-xs text-slate-500">Lançado por {x.autor?.nome}</p>
            </div>
            {x.registrado_por === perfil.id && Date.now() - Date.parse(x.criado_em) < 24 * 3600_000 && (
              <form action={apagarVacina}>
                <input type="hidden" name="residente_id" value={id} />
                <input type="hidden" name="registro_id" value={x.id} />
                <button className="text-sm font-semibold text-rose-700 underline">Apagar lançamento</button>
              </form>
            )}
          </article>
        ))}
      </main>
    </Moldura>
  );
}
