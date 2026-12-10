import { redirect } from "next/navigation";
import { exigirPerfil } from "@/lib/sessao";

export default async function Inicio() {
  const perfil = await exigirPerfil();
  redirect(perfil.papel !== "colaborador" ? "/painel" : perfil.nutricionista ? "/cardapio" : "/tarefas");
}
