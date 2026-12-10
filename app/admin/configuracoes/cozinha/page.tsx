import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import TopoConfig from "@/components/config/TopoConfig";
import { salvarConfigCozinha } from "@/app/cardapio/acoes";
import { REFEICOES } from "@/lib/cardapio";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";

export default async function ConfigCozinha({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil(["admin"]);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: areas }, { data: cozinha }] = await Promise.all([
    sb.from("areas").select("id, nome").eq("ativa", true).order("nome"),
    sb.from("config_cozinha").select("*").maybeSingle(),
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
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16 md:p-6">
        <TopoConfig titulo="Cozinha e cardápio" descricao="Quem recebe as tarefas das refeições e em que horário." />
        <Avisos {...sp} />
        {cozinha ? (
        <form action={salvarConfigCozinha} className="cartao grid gap-4 sm:grid-cols-2">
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
        ) : (
          <p className="cartao text-slate-600">A configuração da cozinha ainda não existe. Rode a atualização do cardápio no Supabase.</p>
        )}
      </main>
    </Moldura>
  );
}
