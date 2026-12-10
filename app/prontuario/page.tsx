import Link from "next/link";
import Moldura from "@/components/Moldura";
import RegistrarSaude from "@/components/prontuario/RegistrarSaude";
import AtivarAlertas from "@/components/AtivarAlertas";
import { exigirPerfil } from "@/lib/sessao";
import { veProntuario } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { SINAIS, type Faixas, type TipoSinal } from "@/lib/prontuario";
import { dataHoraLocal } from "@/lib/tarefas";

interface Sinal {
  id: string;
  residente_id: string;
  medido_em: string;
  fora_faixa: string[];
  residente: { nome: string } | null;
}

export default async function Prontuario() {
  const perfil = await exigirPerfil();
  const completo = veProntuario(perfil);
  const sb = await supabaseServidor();
  const desde = new Date(Date.now() - 24 * 3_600_000).toISOString();
  const [{ data: residentes }, { data: faixasBrutas }, { data: alertas }, { data: intercorrencias }] = await Promise.all([
    sb.from("residentes").select("id, nome, quarto").eq("ativo", true).order("nome"),
    sb.from("faixas_sinais").select("residente_id, tipo, minimo, maximo"),
    sb
      .from("sinais_vitais")
      .select("id, residente_id, medido_em, fora_faixa, residente:residentes(nome)")
      .gte("medido_em", desde)
      .neq("fora_faixa", "{}")
      .order("medido_em", { ascending: false }),
    sb
      .from("registros_prontuario")
      .select("id, residente_id, categoria, texto, ocorrido_em, residente:residentes(nome)")
      .eq("tipo", "intercorrencia")
      .gte("ocorrido_em", desde)
      .order("ocorrido_em", { ascending: false }),
  ]);
  const faixas: Record<string, Faixas> = {};
  for (const f of faixasBrutas ?? []) (faixas[f.residente_id] ??= {})[f.tipo as TipoSinal] = { minimo: f.minimo, maximo: f.maximo };
  const foraFaixa = (alertas ?? []) as unknown as Sinal[];
  const inter = (intercorrencias ?? []) as unknown as { id: string; residente_id: string; categoria: string | null; texto: string; ocorrido_em: string; residente: { nome: string } | null }[];

  return (
    <Moldura perfil={perfil} atual="/prontuario">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <header>
          <h1 className="text-2xl font-bold">Saúde</h1>
          <p className="text-slate-600">Registre sinais vitais e anotações. Funciona mesmo sem internet.</p>
        </header>

        {completo && <AtivarAlertas perfilId={perfil.id} />}

        <section className="cartao">
          <RegistrarSaude perfilId={perfil.id} residentes={residentes ?? []} faixas={faixas} />
        </section>

        {(foraFaixa.length > 0 || inter.length > 0) && (
          <section className="space-y-2">
            <h2 className="text-lg font-bold">{completo ? "Últimas 24 horas: atenção" : "Seus registros com atenção (24 horas)"}</h2>
            {foraFaixa.map((s) => (
              <Link key={s.id} href={completo ? `/prontuario/${s.residente_id}` : "#"} className="cartao block border-l-4 border-l-rose-600">
                <p className="font-semibold">{s.residente?.nome}</p>
                <p className="text-sm text-rose-700">
                  Fora da faixa: {s.fora_faixa.map((t) => SINAIS.find((x) => x.tipo === t)?.nome).join(", ")} · {dataHoraLocal(s.medido_em)}
                </p>
              </Link>
            ))}
            {inter.map((g) => (
              <Link key={g.id} href={completo ? `/prontuario/${g.residente_id}` : "#"} className="cartao block border-l-4 border-l-amber-500">
                <p className="font-semibold">
                  {g.residente?.nome}: {g.categoria ?? "Intercorrência"}
                </p>
                <p className="text-sm text-slate-600">
                  {g.texto} · {dataHoraLocal(g.ocorrido_em)}
                </p>
              </Link>
            ))}
          </section>
        )}

        {completo && (
          <section className="space-y-2">
            <h2 className="text-lg font-bold">Prontuário por residente</h2>
            <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {(residentes ?? []).map((r) => (
                <li key={r.id}>
                  <Link href={`/prontuario/${r.id}`} className="flex min-h-12 items-center justify-between px-4 py-2 hover:bg-slate-50">
                    <span className="font-medium">{r.nome}</span>
                    {r.quarto && <span className="text-sm text-slate-500">Quarto {r.quarto}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </Moldura>
  );
}
