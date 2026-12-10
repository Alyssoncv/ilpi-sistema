import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import TopoConfig from "@/components/config/TopoConfig";
import { salvarConfigAgenda } from "@/app/agenda/acoes";
import { lerConfig } from "@/app/agenda/dados";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { DIAS_SEMANA } from "@/lib/tarefas";

export default async function ConfigAgenda({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil(["admin"]);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [cfg, { data: areas }] = await Promise.all([lerConfig(), sb.from("areas").select("id, nome").eq("ativa", true).order("nome")]);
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
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16 md:p-6">
        <TopoConfig titulo="Visitas e consultas" descricao="Horários de visita e quem recebe as tarefas de preparo." />
        <Avisos {...sp} />
        <form action={salvarConfigAgenda} className="cartao grid gap-4 sm:grid-cols-2">
          <h2 className="text-lg sm:col-span-2">Visitas</h2>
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
                <label key={d} className="flex items-center gap-1 min-h-10 rounded-lg border border-slate-200 px-3 py-1">
                  <input type="checkbox" name="visita_dias" value={i} defaultChecked={cfg.visita_dias.includes(i)} />
                  {d}
                </label>
              ))}
            </div>
          </fieldset>
          <h2 id="consultas" className="scroll-mt-20 border-t border-slate-200 pt-4 text-lg sm:col-span-2">Consultas e exames</h2>
          <label className="sm:col-span-2">
            <span className="rotulo">Área que recebe as tarefas de preparo e acompanhamento</span>
            <select name="area_consultas_id" className="campo" defaultValue={cfg.area_consultas_id ?? ""}>
              <OpcoesArea />
            </select>
            <span className="mt-1 block text-xs text-slate-500">
              Se a consulta tiver alguém escolhido para acompanhar, a tarefa vai direto para essa pessoa.
            </span>
          </label>
          <button className="botao sm:col-span-2">Salvar visitas e consultas</button>
        </form>
      </main>
    </Moldura>
  );
}
