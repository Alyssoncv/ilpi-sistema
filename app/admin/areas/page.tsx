import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import TopoConfig from "@/components/config/TopoConfig";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { alternarArea, criarArea } from "../acoes";

export default async function Areas({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil(["admin"]);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const { data: areas } = await sb.from("areas").select("id, nome, ativa").order("nome");
  return (
    <Moldura perfil={perfil} atual="/admin/areas">
      <main className="mx-auto max-w-2xl space-y-4 p-4 pb-16">
        <TopoConfig titulo="Áreas" descricao="Cada colaborador e cada tarefa pertence a uma área. O colaborador só vê as tarefas da sua." />
        <Avisos {...sp} />
        <form action={criarArea} className="flex gap-2">
          <input name="nome" className="campo" placeholder="Nova área, ex.: Lavanderia" required />
          <button className="botao shrink-0">Adicionar</button>
        </form>
        <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
          {(areas ?? []).map((a) => (
            <li key={a.id} className="flex items-center justify-between p-3">
              <span className={a.ativa ? "" : "text-slate-400 line-through"}>{a.nome}</span>
              <form action={alternarArea}>
                <input type="hidden" name="id" value={a.id} />
                <input type="hidden" name="ativar" value={a.ativa ? "0" : "1"} />
                <button className="text-sm text-teal-800 underline">{a.ativa ? "Desativar" : "Reativar"}</button>
              </form>
            </li>
          ))}
        </ul>
      </main>
    </Moldura>
  );
}
