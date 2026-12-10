import Link from "next/link";
import Moldura from "@/components/Moldura";
import { NOMES_TIPO_CONSULTA } from "@/lib/agenda";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { diaLocal, horaLocal, limitesDoDia, primeiraMaiuscula } from "@/lib/tarefas";

interface Item {
  quando: string;
  tipo: "visita" | "consulta";
  texto: string;
  detalhe: string;
  href: string;
}

export default async function Agenda({ searchParams }: { searchParams: Promise<{ dia?: string }> }) {
  const perfil = await exigirPerfil(GESTORES);
  const sp = await searchParams;
  const primeiro = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia! : diaLocal(new Date());
  const dias = Array.from({ length: 7 }, (_, i) =>
    diaLocal(new Date(new Date(`${primeiro}T12:00:00-03:00`).getTime() + i * 86_400_000)),
  );
  const inicio = limitesDoDia(dias[0]).inicio;
  const fim = limitesDoDia(dias[6]).fim;
  const sb = await supabaseServidor();
  const [{ data: visitas }, { data: consultas }] = await Promise.all([
    sb
      .from("visitas")
      .select("id, inicio, visitante_nome, parentesco, status, residente:residentes(nome)")
      .gte("inicio", inicio)
      .lt("inicio", fim)
      .neq("status", "cancelada"),
    sb
      .from("consultas")
      .select("id, data_hora, tipo, descricao, local_tipo, status, residente:residentes(nome)")
      .gte("data_hora", inicio)
      .lt("data_hora", fim)
      .neq("status", "cancelada"),
  ]);
  type V = { id: string; inicio: string; visitante_nome: string; parentesco: string | null; residente: { nome: string } | null };
  type C = { id: string; data_hora: string; tipo: string; descricao: string; local_tipo: string; residente: { nome: string } | null };
  const itens: Item[] = [
    ...((visitas ?? []) as unknown as V[]).map((v) => ({
      quando: v.inicio,
      tipo: "visita" as const,
      texto: `Visita para ${v.residente?.nome}`,
      detalhe: `${v.visitante_nome}${v.parentesco ? ` (${v.parentesco})` : ""}`,
      href: `/visitas?dia=${diaLocal(new Date(v.inicio))}`,
    })),
    ...((consultas ?? []) as unknown as C[]).map((c) => ({
      quando: c.data_hora,
      tipo: "consulta" as const,
      texto: `${NOMES_TIPO_CONSULTA[c.tipo]}: ${c.residente?.nome}`,
      detalhe: `${c.descricao} · ${c.local_tipo === "externa" ? "fora da ILPI" : "na ILPI"}`,
      href: `/consultas/${c.id}`,
    })),
  ].sort((a, b) => a.quando.localeCompare(b.quando));

  const anterior = diaLocal(new Date(new Date(`${primeiro}T12:00:00-03:00`).getTime() - 7 * 86_400_000));
  return (
    <Moldura perfil={perfil} atual="/agenda">
      <main className="mx-auto max-w-4xl space-y-5 p-4 pb-16">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-bold">Agenda da semana</h1>
          <div className="flex gap-2">
            <Link className="botao-secundario !min-h-10" href={`/agenda?dia=${anterior}`}>
              ‹ Anterior
            </Link>
            <Link className="botao-secundario !min-h-10" href={`/agenda?dia=${dias[6]}`}>
              Próxima ›
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/visitas" className="botao">
            Agendar visita
          </Link>
          <Link href="/consultas" className="botao-secundario">
            Agendar consulta ou exame
          </Link>
        </div>
        {dias.map((dia) => {
          const doDia = itens.filter((i) => diaLocal(new Date(i.quando)) === dia);
          const titulo = primeiraMaiuscula(
            new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit" }).format(
              new Date(`${dia}T12:00:00-03:00`),
            ),
          );
          return (
            <section key={dia} className="space-y-2">
              <h2 className="font-bold">{titulo}</h2>
              {doDia.length === 0 ? (
                <p className="text-sm text-slate-500">Nada agendado.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
                  {doDia.map((i) => (
                    <li key={i.href + i.quando}>
                      <Link href={i.href} className="flex gap-3 p-3">
                        <span className="w-12 shrink-0 font-bold tabular-nums">{horaLocal(i.quando)}</span>
                        <span>
                          <span
                            className={`mr-2 rounded px-1.5 py-0.5 text-xs font-semibold ${
                              i.tipo === "visita" ? "bg-sky-100 text-sky-800" : "bg-amber-100 text-amber-900"
                            }`}
                          >
                            {i.tipo === "visita" ? "Visita" : "Saúde"}
                          </span>
                          <span className="font-medium">{i.texto}</span>
                          <span className="block text-sm text-slate-500">{i.detalhe}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </main>
    </Moldura>
  );
}
