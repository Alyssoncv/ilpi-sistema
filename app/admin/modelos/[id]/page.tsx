import Link from "next/link";
import { notFound } from "next/navigation";
import Avisos from "@/components/Avisos";
import Cabecalho from "@/components/Cabecalho";
import FormModelo, { type Modelo } from "@/components/FormModelo";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { opcoesDoFormulario } from "../dados";

export default async function EditarModelo({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil(GESTORES);
  const { id } = await params;
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data }, opcoes] = await Promise.all([
    sb.from("modelos_tarefa").select("*").eq("id", id).maybeSingle(),
    opcoesDoFormulario(),
  ]);
  if (!data) notFound();
  return (
    <>
      <Cabecalho perfil={perfil} atual="/admin/modelos" />
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href="/admin/modelos" className="text-sm font-semibold text-teal-800">
          ← Tarefas da rotina
        </Link>
        <h1 className="text-xl font-bold">{data.titulo}</h1>
        <Avisos {...sp} />
        <div className="cartao">
          <FormModelo m={data as Modelo} {...opcoes} />
        </div>
      </main>
    </>
  );
}
