import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { salvarConfigAgenda } from "@/app/agenda/acoes";
import { lerConfig } from "@/app/agenda/dados";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { DIAS_SEMANA } from "@/lib/tarefas";
import { salvarConfigCozinha } from "@/app/cardapio/acoes";
import { REFEICOES } from "@/lib/cardapio";
import { salvarInstituicao } from "@/app/nutricao/acoes";

export default async function Configuracoes({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil(["admin"]);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [cfg, { data: areas }, { data: cozinha }, { data: inst }] = await Promise.all([
    lerConfig(),
    sb.from("areas").select("id, nome").eq("ativa", true).order("nome"),
    sb.from("config_cozinha").select("*").maybeSingle(),
    sb.from("config_instituicao").select("*").maybeSingle(),
  ]);
  const OpcoesArea = () => (
    <>
      <option value="">Não criar tarefa</option>
      {(areas ?? []).map((a) => (
        <option key={a.id} value={a.id}>
          {a.nome}
        </option>
      ))}
    </>
  );
  return (
    <Moldura perfil={perfil} atual="/admin/configuracoes">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <h1 className="text-xl font-bold">Configurações</h1>
        <Avisos {...sp} />
        {inst && (
          <form action={salvarInstituicao} className="cartao grid gap-4 sm:grid-cols-2">
            <h2 className="font-bold sm:col-span-2">Instituição (cabeçalho dos documentos)</h2>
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
            <button className="botao sm:col-span-2">Salvar instituição</button>
          </form>
        )}
        <form action={salvarConfigAgenda} className="cartao grid gap-4 sm:grid-cols-2">
          <h2 className="font-bold sm:col-span-2">Visitas</h2>
          <label>
            <span className="rotulo">Primeiro horário</span>
            <input type="time" name="visita_inicio" className="campo" defaultValue={cfg.visita_inicio.slice(0, 5)} required />
          </label>
          <label>
            <span className="rotulo">Visitas terminam até</span>
            <input type="time" name="visita_fim" className="campo" defaultValue={cfg.visita_fim.slice(0, 5)} required />
          </label>
          <label>
            <span className="rotulo">Duração padrão (min)</span>
            <input type="number" name="visita_duracao_min" min={15} max={480} step={15} className="campo" defaultValue={cfg.visita_duracao_min} />
          </label>
          <label>
            <span className="rotulo">Intervalo entre horários (min)</span>
            <input type="number" name="visita_intervalo_min" min={15} max={240} step={15} className="campo" defaultValue={cfg.visita_intervalo_min} />
          </label>
          <label>
            <span className="rotulo">Máximo de visitas ao mesmo tempo</span>
            <input type="number" name="visita_max_simultaneas" min={1} max={50} className="campo" defaultValue={cfg.visita_max_simultaneas} />
          </label>
          <label>
            <span className="rotulo">Área que prepara o residente para a visita</span>
            <select name="area_preparo_visita_id" className="campo" defaultValue={cfg.area_preparo_visita_id ?? ""}>
              <OpcoesArea />
            </select>
          </label>
          <fieldset className="sm:col-span-2">
            <legend className="rotulo">Dias com visita</legend>
            <div className="flex flex-wrap gap-2">
              {DIAS_SEMANA.map((d, i) => (
                <label key={d} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1">
                  <input type="checkbox" name="visita_dias" value={i} defaultChecked={cfg.visita_dias.includes(i)} />
                  {d}
                </label>
              ))}
            </div>
          </fieldset>
          <h2 className="font-bold sm:col-span-2">Consultas e exames</h2>
          <label className="sm:col-span-2">
            <span className="rotulo">Área que recebe as tarefas de preparo e acompanhamento</span>
            <select name="area_consultas_id" className="campo" defaultValue={cfg.area_consultas_id ?? ""}>
              <OpcoesArea />
            </select>
            <span className="mt-1 block text-xs text-slate-500">
              Se a consulta tiver alguém escolhido para acompanhar, a tarefa vai direto para essa pessoa.
            </span>
          </label>
          <button className="botao sm:col-span-2">Salvar</button>
        </form>

        {cozinha && (
          <form action={salvarConfigCozinha} className="cartao grid gap-4 sm:grid-cols-2">
            <h2 className="font-bold sm:col-span-2">Cozinha e cardápio</h2>
            <label>
              <span className="rotulo">Área da cozinha (recebe as refeições e a véspera)</span>
              <select name="area_cozinha_id" className="campo" defaultValue={cozinha.area_cozinha_id ?? ""}>
                <OpcoesArea />
              </select>
            </label>
            <label>
              <span className="rotulo">Área que ajuda os idosos a comer</span>
              <select name="area_ajuda_id" className="campo" defaultValue={cozinha.area_ajuda_id ?? ""}>
                <OpcoesArea />
              </select>
            </label>
            <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:grid-cols-4">
              {REFEICOES.map((r) => (
                <label key={r.id}>
                  <span className="rotulo">{r.nome}</span>
                  <input type="time" name={`h_${r.id}`} className="campo" defaultValue={String(cozinha[`h_${r.id}`] ?? r.padrao).slice(0, 5)} />
                </label>
              ))}
              <label>
                <span className="rotulo">Tarefas de véspera</span>
                <input type="time" name="h_vespera" className="campo" defaultValue={String(cozinha.h_vespera ?? "14:00").slice(0, 5)} />
              </label>
            </div>
            <p className="text-xs text-slate-500 sm:col-span-2">
              Ao salvar, as tarefas ainda não feitas dos cardápios publicados passam a usar estes horários e áreas.
            </p>
            <button className="botao sm:col-span-2">Salvar cozinha</button>
          </form>
        )}
      </main>
    </Moldura>
  );
}
