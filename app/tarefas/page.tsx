import Cabecalho from "@/components/Cabecalho";
import ListaTarefas from "@/components/tarefas/ListaTarefas";
import { exigirPerfil } from "@/lib/sessao";

export default async function PaginaTarefas() {
  const perfil = await exigirPerfil();
  return (
    <>
      <Cabecalho perfil={perfil} atual="/tarefas" />
      <ListaTarefas perfil={perfil} />
    </>
  );
}
