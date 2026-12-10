import Moldura from "@/components/Moldura";
import ListaTarefas from "@/components/tarefas/ListaTarefas";
import { exigirPerfil } from "@/lib/sessao";

export default async function PaginaTarefas() {
  const perfil = await exigirPerfil();
  return (
    <Moldura perfil={perfil} atual="/tarefas">
      <ListaTarefas perfil={perfil} />
    </Moldura>
  );
}
