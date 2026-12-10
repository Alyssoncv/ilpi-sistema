import Link from "next/link";
import { redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { CONDICOES, fimVigencia, METAS_PADRAO, NIVEIS_REDE, type LinhaRede, type Meta } from "@/lib/pais";
import { exigirPerfil } from "@/lib/sessao";
import { podeIndicadores } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { diaLocal } from "@/lib/tarefas";
import { salvarPais } from "../acoes";

type Plano = {
  id: string;
  versao: string;
  descricao: string | null;
  vigencia_inicio: string;
  vigencia_fim: string;
  articulacao: { orgao?: string; contato?: string; pactuacoes?: string };
  rede: LinhaRede[];
  cuidados: Record<string, string>;
  outras_condicoes: string | null;
  metas: Meta[];
};

/** Formulário do PAIS: o que o sistema não sabe sozinho (vigência, rede de saúde, cuidados, metas). */
export default async function EditarPais({ searchParams }: { searchParams: Promise<{ novo?: string; aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil();
  if (!podeIndicadores(perfil)) redirect("/pais");
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const { data } = await sb.from("pais_planos").select("*").order("vigencia_inicio", { ascending: false }).limit(1).maybeSingle();
  const atual = data as Plano | null;
  const novo = !atual || sp.novo === "1";
  const hoje = diaLocal(new Date());
  const proximaVersao = atual ? `${Math.floor(Number(atual.versao) || 1) + 1}.0` : "1.0";
  const p = {
    versao: novo ? proximaVersao : atual!.versao,
    descricao: novo ? (atual ? "Novo plano (a cada 2 anos)" : "Elaboração inicial do documento") : atual!.descricao ?? "",
    inicio: novo ? hoje : atual!.vigencia_inicio,
    fim: novo ? fimVigencia(hoje) : atual!.vigencia_fim,
    articulacao: atual?.articulacao ?? {},
    rede: atual?.rede?.length ? atual.rede : NIVEIS_REDE.map((n) => ({ ...n, tipo: "", contato: "", como: "" })),
    cuidados: atual?.cuidados ?? {},
    outras: atual?.outras_condicoes ?? "",
    metas: atual?.metas?.length ? atual.metas : METAS_PADRAO,
  };
  const rede = [...p.rede, ...Array.from({ length: 2 }, () => ({ nivel: "", servico: "", tipo: "", contato: "", como: "" }))];
  const metas = [...p.metas, ...Array.from({ length: 2 }, () => ({ meta: "", medida: "", prazo: "", responsavel: "" }))];

  return (
    <Moldura perfil={perfil} atual="/relatorios">
      <main className="mx-auto max-w-4xl space-y-4 p-4 pb-16">
        <Link href="/pais" className="text-sm font-semibold text-teal-800">
          ← PAIS
        </Link>
        <h1 className="text-2xl font-bold">{novo ? "Novo PAIS" : `Editar PAIS ${p.versao}`}</h1>
        <p className="text-slate-600">O perfil dos residentes, as doenças, a vacinação, as escalas e os indicadores o sistema preenche sozinho.</p>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <form action={salvarPais} className="space-y-4">
          {!novo && <input type="hidden" name="id" value={atual!.id} />}
          <input type="hidden" name="rede_linhas" value={rede.length} />
          <input type="hidden" name="meta_linhas" value={metas.length} />

          <section className="cartao grid gap-3 sm:grid-cols-4">
            <h2 className="text-lg font-bold sm:col-span-4">1. Vigência (2 anos)</h2>
            <label>
              <span className="rotulo">Versão</span>
              <input name="versao" className="campo" defaultValue={p.versao} required />
            </label>
            <label>
              <span className="rotulo">Início</span>
              <input type="date" name="vigencia_inicio" className="campo" defaultValue={p.inicio} required />
            </label>
            <label>
              <span className="rotulo">Fim</span>
              <input type="date" name="vigencia_fim" className="campo" defaultValue={p.fim} required />
            </label>
            <label>
              <span className="rotulo">Descrição da versão</span>
              <input name="descricao" className="campo" defaultValue={p.descricao} />
            </label>
            <h3 className="font-bold sm:col-span-4">Articulação com o gestor local de saúde (art. 36)</h3>
            <label className="sm:col-span-2">
              <span className="rotulo">Órgão e pessoa contatada</span>
              <input name="art_orgao" className="campo" defaultValue={p.articulacao.orgao ?? ""} placeholder="Secretaria Municipal de Saúde, UBS de referência" />
            </label>
            <label className="sm:col-span-2">
              <span className="rotulo">Data e forma do contato</span>
              <input name="art_contato" className="campo" defaultValue={p.articulacao.contato ?? ""} placeholder="Reunião, ofício, e-mail" />
            </label>
            <label className="sm:col-span-4">
              <span className="rotulo">Pactuações feitas</span>
              <textarea name="art_pactuacoes" rows={2} className="campo" defaultValue={p.articulacao.pactuacoes ?? ""} placeholder="Vacinação, visitas da equipe de saúde da família, referências" />
            </label>
          </section>

          <section className="cartao space-y-3">
            <h2 className="text-lg font-bold">3. Cuidado previsto para cada condição</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {CONDICOES.map((c) => (
                <label key={c.id}>
                  <span className="rotulo">{c.nome}</span>
                  <input name={`cuidado_${c.id}`} className="campo" defaultValue={p.cuidados[c.id] ?? c.cuidado} />
                </label>
              ))}
            </div>
            <label className="block">
              <span className="rotulo">Outras condições (nome, nº de residentes e cuidado)</span>
              <textarea name="outras_condicoes" rows={2} className="campo" defaultValue={p.outras} />
            </label>
          </section>

          <section className="cartao space-y-3">
            <h2 className="text-lg font-bold">4. Recursos de saúde da rede (art. 37, II)</h2>
            <p className="text-sm text-slate-600">O serviço de remoção é obrigatório (art. 43). Linhas sem nível e sem serviço são descartadas.</p>
            {rede.map((l, i) => (
              <fieldset key={i} className="grid gap-2 border-t border-slate-100 pt-2 sm:grid-cols-5">
                <input name={`rede_${i}_nivel`} className="campo" defaultValue={l.nivel} placeholder="Nível de atenção" aria-label="Nível de atenção" />
                <input name={`rede_${i}_servico`} className="campo" defaultValue={l.servico} placeholder="Serviço" aria-label="Serviço" />
                <select name={`rede_${i}_tipo`} className="campo" defaultValue={l.tipo} aria-label="Público ou privado">
                  <option value="">Público ou privado</option>
                  <option value="Público">Público</option>
                  <option value="Privado">Privado</option>
                </select>
                <input name={`rede_${i}_contato`} className="campo" defaultValue={l.contato} placeholder="Endereço e telefone" aria-label="Endereço e telefone" />
                <input name={`rede_${i}_como`} className="campo" defaultValue={l.como} placeholder="Como acionar" aria-label="Como acionar" />
              </fieldset>
            ))}
          </section>

          <section className="cartao space-y-3">
            <h2 className="text-lg font-bold">8. Metas do período</h2>
            {metas.map((m, i) => (
              <fieldset key={i} className="grid gap-2 border-t border-slate-100 pt-2 sm:grid-cols-[2fr_1.5fr_1fr_1fr]">
                <input name={`meta_${i}_meta`} className="campo" defaultValue={m.meta} placeholder="Meta" aria-label="Meta" />
                <input name={`meta_${i}_medida`} className="campo" defaultValue={m.medida} placeholder="Como medir" aria-label="Como medir" />
                <input name={`meta_${i}_prazo`} className="campo" defaultValue={m.prazo} placeholder="Prazo" aria-label="Prazo" />
                <input name={`meta_${i}_responsavel`} className="campo" defaultValue={m.responsavel} placeholder="Responsável" aria-label="Responsável" />
              </fieldset>
            ))}
            <p className="text-xs text-slate-500">Para mais linhas, salve: aparecem linhas novas. Para tirar uma meta, apague o texto.</p>
          </section>

          <button className="botao">{novo ? "Criar o PAIS" : "Salvar"}</button>
        </form>
      </main>
    </Moldura>
  );
}
