import Link from "next/link";
import { notFound } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import RegistrosResidente from "@/components/cuidados/RegistrosResidente";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { META_AGUA_PADRAO, ultimaPorRefeicao } from "@/lib/cuidados";
import type { Refeicao } from "@/lib/cardapio";
import { diaLocal, limitesDoDia } from "@/lib/tarefas";
import { salvarMetas } from "../acoes";

export default async function CuidadosResidente({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil();
  const { id } = await params;
  const sp = await searchParams;
  const hoje = diaLocal(new Date());
  const { inicio, fim } = limitesDoDia(hoje);
  const sb = await supabaseServidor();
  const [{ data: r }, { data: meta }, { data: alim }, { data: agua }, { data: banhos }, { data: dec }] = await Promise.all([
    sb.from("residentes").select("id, nome, quarto, alergias, dieta_pastosa, ajuda_alimentar").eq("id", id).maybeSingle(),
    sb.from("metas_cuidado").select("meta_agua_ml, decubito_horas").eq("residente_id", id).maybeSingle(),
    sb.from("registros_alimentacao").select("refeicao, aceitacao, registrado_em").eq("residente_id", id).eq("dia", hoje),
    sb.from("registros_hidratacao").select("ml").eq("residente_id", id).gte("momento", inicio).lt("momento", fim),
    sb.from("registros_higiene").select("id").eq("residente_id", id).gte("momento", inicio).lt("momento", fim),
    sb.from("registros_decubito").select("momento, posicao").eq("residente_id", id).gte("momento", new Date(Date.now() - 24 * 3600_000).toISOString()).order("momento", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!r) notFound();
  const pode = podeEditarFicha(perfil);
  const metaAgua = meta?.meta_agua_ml ?? META_AGUA_PADRAO;

  return (
    <Moldura perfil={perfil} atual="/cuidados">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href="/cuidados" className="text-sm font-semibold text-teal-800">
          ← Registros do dia
        </Link>
        <header>
          <h1 className="text-2xl font-bold">{r.nome}</h1>
          <p className="text-slate-600">
            {[r.quarto && `Quarto ${r.quarto}`, r.dieta_pastosa && "dieta pastosa", r.ajuda_alimentar && "precisa de ajuda para comer"].filter(Boolean).join(" · ")}
          </p>
          {r.alergias && <p className="font-semibold text-rose-700">Alergias: {r.alergias}</p>}
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <RegistrosResidente
          perfilId={perfil.id}
          residente={{ id: r.id, nome: r.nome }}
          estado={{
            dia: hoje,
            refeicoes: ultimaPorRefeicao((alim ?? []) as { refeicao: Refeicao; aceitacao: number; registrado_em: string }[]),
            totalAgua: (agua ?? []).reduce((s, a) => s + a.ml, 0),
            metaAgua,
            banhos: (banhos ?? []).length,
            ultimoDecubito: dec ?? null,
            decubitoHoras: meta?.decubito_horas ?? null,
          }}
        />

        {pode && (
          <details className="cartao">
            <summary className="cursor-pointer font-bold">Metas da enfermagem (água e decúbito)</summary>
            <form action={salvarMetas} className="mt-3 grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="residente_id" value={id} />
              <label>
                <span className="rotulo">Meta de água por dia (mL)</span>
                <input name="meta_agua_ml" inputMode="numeric" className="campo" defaultValue={metaAgua} required />
              </label>
              <label>
                <span className="rotulo">Mudança de decúbito</span>
                <select name="decubito_horas" className="campo" defaultValue={meta?.decubito_horas ?? ""}>
                  <option value="">Sem indicação</option>
                  {[2, 3, 4].map((h) => (
                    <option key={h} value={h}>
                      A cada {h} horas
                    </option>
                  ))}
                </select>
              </label>
              <button className="botao sm:col-span-2 sm:justify-self-start">Salvar metas</button>
            </form>
          </details>
        )}
      </main>
    </Moldura>
  );
}
