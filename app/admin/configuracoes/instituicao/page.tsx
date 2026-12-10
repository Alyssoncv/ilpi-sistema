import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import TopoConfig from "@/components/config/TopoConfig";
import { salvarInstituicao } from "@/app/nutricao/acoes";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";

export default async function ConfigInstituicao({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil(["admin"]);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const { data: inst } = await sb.from("config_instituicao").select("*").maybeSingle();
  return (
    <Moldura perfil={perfil} atual="/admin/configuracoes">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16 md:p-6">
        <TopoConfig titulo="Instituição" descricao="Nome e dados que saem no cabeçalho dos documentos (receituário, pedidos de exame, avaliações)." />
        <Avisos {...sp} />
        {inst ? (
          <form action={salvarInstituicao} className="cartao grid gap-4 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className="rotulo">Nome</span>
              <input name="nome" className="campo" defaultValue={inst.nome} required />
            </label>
            <label className="sm:col-span-2">
              <span className="rotulo">Endereço</span>
              <input name="endereco" className="campo" defaultValue={inst.endereco ?? ""} />
            </label>
            <label>
              <span className="rotulo">Telefone</span>
              <input name="telefone" className="campo" defaultValue={inst.telefone ?? ""} />
            </label>
            <label>
              <span className="rotulo">CNPJ</span>
              <input name="cnpj" className="campo" defaultValue={inst.cnpj ?? ""} />
            </label>
            <label className="sm:col-span-2">
              <span className="rotulo">Responsável técnico (nome e registro)</span>
              <input name="responsavel_tecnico" className="campo" defaultValue={inst.responsavel_tecnico ?? ""} placeholder="Ex.: Joana Silva, COREN-GO 123456" />
            </label>
            <button className="botao sm:col-span-2">Salvar instituição</button>
          </form>
        ) : (
          <p className="cartao text-slate-600">A tabela da instituição ainda não existe. Rode a atualização da nutrição no Supabase.</p>
        )}
      </main>
    </Moldura>
  );
}
