import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { NOMES_PAPEL, NOMES_TURNO, type Perfil } from "@/lib/tipos";
import { alternarAtivo, atualizarColaborador, criarColaborador, trocarSenha } from "../acoes";

function OpcoesArea({ areas }: { areas: { id: string; nome: string }[] }) {
  return (
    <>
      <option value="">Sem área</option>
      {areas.map((a) => (
        <option key={a.id} value={a.id}>
          {a.nome}
        </option>
      ))}
    </>
  );
}
function OpcoesTurno() {
  return (
    <>
      <option value="">Qualquer turno</option>
      {Object.entries(NOMES_TURNO).map(([v, n]) => (
        <option key={v} value={v}>
          {n}
        </option>
      ))}
    </>
  );
}
function OpcoesPapel() {
  return (
    <>
      {Object.entries(NOMES_PAPEL).map(([v, n]) => (
        <option key={v} value={v}>
          {n}
        </option>
      ))}
    </>
  );
}

export default async function Equipe({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil(["admin"]);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: pessoas }, { data: areas }] = await Promise.all([
    sb.from("perfis").select("*").order("ativo", { ascending: false }).order("nome"),
    sb.from("areas").select("id, nome").eq("ativa", true).order("nome"),
  ]);
  const listaAreas = areas ?? [];

  return (
    <Moldura perfil={perfil} atual="/admin/equipe">
      <main className="mx-auto max-w-4xl space-y-6 p-4 pb-16">
        <h1 className="text-xl font-bold">Equipe ({(pessoas ?? []).filter((p) => p.ativo).length} ativos)</h1>
        <Avisos {...sp} />

        <details className="cartao" open={!pessoas?.length || undefined}>
          <summary className="cursor-pointer font-semibold">Cadastrar colaborador</summary>
          <form action={criarColaborador} className="mt-4 grid gap-3 sm:grid-cols-2">
            <label>
              <span className="rotulo">Nome</span>
              <input name="nome" className="campo" required />
            </label>
            <label>
              <span className="rotulo">Usuário para entrar (sem espaços)</span>
              <input name="usuario" className="campo" placeholder="maria.silva" autoCapitalize="none" required />
            </label>
            <label>
              <span className="rotulo">Senha inicial (mín. 6)</span>
              <input name="senha" className="campo" minLength={6} required />
            </label>
            <label>
              <span className="rotulo">Função no sistema</span>
              <select name="papel" className="campo" defaultValue="colaborador">
                <OpcoesPapel />
              </select>
            </label>
            <label>
              <span className="rotulo">Área</span>
              <select name="area_id" className="campo">
                <OpcoesArea areas={listaAreas} />
              </select>
            </label>
            <label>
              <span className="rotulo">Turno</span>
              <select name="turno" className="campo">
                <OpcoesTurno />
              </select>
            </label>
            <button className="botao sm:col-span-2">Cadastrar</button>
          </form>
        </details>

        <ul className="space-y-3">
          {((pessoas ?? []) as Perfil[]).map((p) => (
            <li key={p.id} className={`cartao space-y-3 ${p.ativo ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold">
                  {p.nome} <span className="font-normal text-slate-500">({p.usuario})</span>
                </p>
                {!p.ativo && <span className="text-sm font-semibold text-rose-700">Desativado</span>}
              </div>
              <form action={atualizarColaborador} className="grid gap-2 sm:grid-cols-4">
                <input type="hidden" name="id" value={p.id} />
                <select name="papel" className="campo" defaultValue={p.papel}>
                  <OpcoesPapel />
                </select>
                <select name="area_id" className="campo" defaultValue={p.area_id ?? ""}>
                  <OpcoesArea areas={listaAreas} />
                </select>
                <select name="turno" className="campo" defaultValue={p.turno ?? ""}>
                  <OpcoesTurno />
                </select>
                <button className="botao-secundario">Salvar</button>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm sm:col-span-4">
                  <label className="flex min-h-10 items-center gap-2">
                    <input type="checkbox" name="da_medicacao" defaultChecked={p.da_medicacao} className="h-5 w-5" />
                    Dá medicação
                  </label>
                  <label className="flex min-h-10 items-center gap-2">
                    <input type="checkbox" name="aprova_receitas" defaultChecked={p.aprova_receitas} className="h-5 w-5" />
                    Aprova receitas (enfermeira)
                  </label>
                  <label className="flex min-h-10 items-center gap-2">
                    <input type="checkbox" name="nutricionista" defaultChecked={p.nutricionista} className="h-5 w-5" />
                    Nutricionista (cardápio e nutrição)
                  </label>
                  <input
                    name="registro_profissional"
                    className="campo !w-48 !py-1.5"
                    defaultValue={p.registro_profissional ?? ""}
                    placeholder="CRN / COREN (opcional)"
                    aria-label="Registro profissional"
                  />
                </div>
              </form>
              {p.id !== perfil.id && (
                <div className="flex flex-wrap gap-3 text-sm">
                  <form action={trocarSenha} className="flex gap-2">
                    <input type="hidden" name="id" value={p.id} />
                    <input name="senha" className="campo !py-1.5" placeholder="Nova senha" minLength={6} required />
                    <button className="shrink-0 text-teal-800 underline">Trocar senha</button>
                  </form>
                  <form action={alternarAtivo}>
                    <input type="hidden" name="id" value={p.id} />
                    <input type="hidden" name="ativar" value={p.ativo ? "0" : "1"} />
                    <button className="text-rose-700 underline">{p.ativo ? "Desativar acesso" : "Reativar acesso"}</button>
                  </form>
                </div>
              )}
            </li>
          ))}
        </ul>
      </main>
    </Moldura>
  );
}
