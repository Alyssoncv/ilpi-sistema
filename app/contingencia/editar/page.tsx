import Link from "next/link";
import { redirect } from "next/navigation";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { CENARIOS, CONTATOS_PADRAO, maisUmAno, type DadosContingencia } from "@/lib/contingencia";
import { exigirPerfil } from "@/lib/sessao";
import { podeIndicadores } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { diaLocal } from "@/lib/tarefas";
import { salvarContingencia } from "../acoes";

export default async function EditarContingencia({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil();
  if (!podeIndicadores(perfil)) redirect("/contingencia");
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const { data } = await sb.from("plano_contingencia").select("*").maybeSingle();
  const hoje = diaLocal(new Date());
  const d = (data?.dados ?? {}) as DadosContingencia;
  const contatos = [...(d.contatos?.length ? d.contatos : CONTATOS_PADRAO), { nome: "", telefone: "" }, { nome: "", telefone: "" }];

  return (
    <Moldura perfil={perfil} atual="/contingencia">
      <main className="mx-auto max-w-4xl space-y-4 p-4 pb-16">
        <Link href="/contingencia" className="text-sm font-semibold text-teal-800">
          ← Plano de contingência
        </Link>
        <h1 className="text-2xl font-bold">{data ? "Editar o plano de contingência" : "Criar o plano de contingência"}</h1>
        <p className="text-slate-600">As ações já vêm escritas. Ajuste à realidade da casa. A lista de evacuação o sistema monta sozinho.</p>
        <Avisos aviso={sp.aviso} erro={sp.erro} />
        <form action={salvarContingencia} className="space-y-4">
          <input type="hidden" name="contato_linhas" value={contatos.length} />
          <section className="cartao grid gap-3 sm:grid-cols-4">
            <h2 className="text-lg font-bold sm:col-span-4">Revisão (todo ano)</h2>
            <label>
              <span className="rotulo">Versão</span>
              <input name="versao" className="campo" defaultValue={data?.versao ?? "1.0"} />
            </label>
            <label>
              <span className="rotulo">Revisado em</span>
              <input type="date" name="revisado_em" className="campo" defaultValue={hoje} max={hoje} required />
            </label>
            <label>
              <span className="rotulo">Próxima revisão</span>
              <input type="date" name="proxima_revisao" className="campo" defaultValue={maisUmAno(hoje)} required />
            </label>
            <label>
              <span className="rotulo">Último simulado</span>
              <input type="date" name="simulado_em" className="campo" defaultValue={data?.simulado_em ?? ""} max={hoje} />
            </label>
          </section>

          <section className="cartao grid gap-3 sm:grid-cols-2">
            <h2 className="text-lg font-bold sm:col-span-2">Quem coordena e para onde ir</h2>
            <label>
              <span className="rotulo">Coordenador da emergência</span>
              <input name="coordenador" className="campo" defaultValue={d.coordenador ?? ""} placeholder="Ex.: supervisor do turno" />
            </label>
            <label>
              <span className="rotulo">Substituto</span>
              <input name="substituto" className="campo" defaultValue={d.substituto ?? ""} placeholder="Ex.: enfermeira ou cuidador mais antigo" />
            </label>
            <label>
              <span className="rotulo">Ponto de encontro</span>
              <input name="ponto_encontro" className="campo" defaultValue={d.ponto_encontro ?? ""} placeholder="Ex.: calçada em frente ao portão" required />
            </label>
            <label>
              <span className="rotulo">Abrigo provisório (se precisar sair da casa)</span>
              <input name="abrigo" className="campo" defaultValue={d.abrigo ?? ""} placeholder="Ex.: salão da igreja vizinha, com acordo" />
            </label>
            <label className="sm:col-span-2">
              <span className="rotulo">Recursos da casa e onde ficam</span>
              <textarea
                name="recursos"
                rows={3}
                className="campo"
                defaultValue={d.recursos ?? ""}
                placeholder="Extintores (quantos e onde), lanternas, gerador, reserva de água (litros), pasta de emergência, chave do portão, maca"
              />
            </label>
          </section>

          <section className="cartao space-y-2">
            <h2 className="text-lg font-bold">Telefones de emergência</h2>
            {contatos.map((c, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-2">
                <input name={`contato_${i}_nome`} className="campo" defaultValue={c.nome} placeholder="Serviço ou pessoa" aria-label="Serviço ou pessoa" />
                <input name={`contato_${i}_telefone`} className="campo" defaultValue={c.telefone} placeholder="Telefone" aria-label="Telefone" inputMode="tel" />
              </div>
            ))}
            <p className="text-xs text-slate-500">Para mais linhas, salve: aparecem linhas novas. Para tirar um contato, apague o nome.</p>
          </section>

          {CENARIOS.map((c) => (
            <section key={c.id} className="cartao space-y-2">
              <h2 className="text-lg font-bold">{c.nome}</h2>
              <label className="block">
                <span className="rotulo">O que fazer</span>
                <textarea name={`cen_${c.id}_acoes`} rows={7} className="campo" defaultValue={d.cenarios?.[c.id]?.acoes ?? c.acoes} />
              </label>
              <label className="block">
                <span className="rotulo">Responsável</span>
                <input name={`cen_${c.id}_resp`} className="campo" defaultValue={d.cenarios?.[c.id]?.responsavel ?? ""} placeholder="Ex.: supervisor do turno" />
              </label>
            </section>
          ))}

          <section className="cartao">
            <label className="block">
              <span className="rotulo">Outras situações e observações</span>
              <textarea name="outros_cenarios" rows={3} className="campo" defaultValue={d.outros_cenarios ?? ""} />
            </label>
          </section>
          <button className="botao">Salvar</button>
        </form>
      </main>
    </Moldura>
  );
}
