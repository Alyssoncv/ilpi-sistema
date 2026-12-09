import Link from "next/link";
import Avisos from "@/components/Avisos";
import Cabecalho from "@/components/Cabecalho";
import FormModelo, { type Modelo } from "@/components/FormModelo";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { DIAS_SEMANA } from "@/lib/tarefas";
import { NOMES_FOTO, NOMES_TURNO, type Turno } from "@/lib/tipos";
import { gerarHoje } from "../acoes";
import { opcoesDoFormulario } from "./dados";

type Linha = Modelo & { area: { nome: string } | null; residente: { nome: string } | null };

function quando(m: Modelo): string {
  const horas = m.horarios.map((h) => h.slice(0, 5)).join(", ");
  if (m.recorrencia === "diaria") return `Todo dia, ${horas}`;
  if (m.recorrencia === "semanal") return `${m.dias_semana.map((d) => DIAS_SEMANA[d]).join(", ")}, ${horas}`;
  return `${m.data_unica?.split("-").reverse().join("/")}, ${horas}`;
}

export default async function Modelos({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil(GESTORES);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data }, opcoes] = await Promise.all([
    sb
      .from("modelos_tarefa")
      .select("*, area:areas(nome), residente:residentes(nome)")
      .order("ativo", { ascending: false })
      .order("titulo"),
    opcoesDoFormulario(),
  ]);
  const modelos = (data ?? []) as Linha[];
  const porArea = new Map<string, Linha[]>();
  for (const m of modelos) {
    const nome = m.area?.nome ?? "Sem área";
    porArea.set(nome, [...(porArea.get(nome) ?? []), m]);
  }

  return (
    <>
      <Cabecalho perfil={perfil} atual="/admin/modelos" />
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold">Tarefas da rotina</h1>
          <form action={gerarHoje}>
            <button className="botao-secundario">Gerar tarefas de hoje agora</button>
          </form>
        </div>
        <p className="text-slate-600">
          Cada modelo vira tarefa automaticamente todo dia, à meia-noite. Mudanças valem para as próximas tarefas geradas.
        </p>
        <Avisos {...sp} />
        <details className="cartao" open={!modelos.length || undefined}>
          <summary className="cursor-pointer font-semibold">Nova tarefa da rotina</summary>
          <div className="mt-4">
            <FormModelo {...opcoes} />
          </div>
        </details>
        {[...porArea.entries()].map(([area, lista]) => (
          <section key={area} className="space-y-2">
            <h2 className="font-bold">
              {area} ({lista.length})
            </h2>
            <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
              {lista.map((m) => (
                <li key={m.id}>
                  <Link href={`/admin/modelos/${m.id}`} className={`block p-3 ${m.ativo ? "" : "opacity-50"}`}>
                    <span className="font-medium">
                      {m.titulo}
                      {m.residente && ` · ${m.residente.nome}`}
                    </span>
                    <span className="block text-sm text-slate-500">
                      {[quando(m), m.turno && NOMES_TURNO[m.turno as Turno], NOMES_FOTO[m.exige_foto as keyof typeof NOMES_FOTO], !m.ativo && "Inativo"]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </>
  );
}
