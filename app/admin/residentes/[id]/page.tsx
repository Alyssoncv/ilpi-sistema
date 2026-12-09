import Link from "next/link";
import { notFound } from "next/navigation";
import Avisos from "@/components/Avisos";
import Cabecalho from "@/components/Cabecalho";
import FormResidente, { type Residente } from "@/components/FormResidente";
import { exigirPerfil, GESTORES } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";

export default async function EditarResidente({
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
  const { data } = await sb.from("residentes").select("*").eq("id", id).maybeSingle();
  if (!data) notFound();
  return (
    <>
      <Cabecalho perfil={perfil} atual="/admin/residentes" />
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href="/admin/residentes" className="text-sm font-semibold text-teal-800">
          ← Residentes
        </Link>
        <h1 className="text-xl font-bold">{data.nome}</h1>
        <Avisos {...sp} />
        <div className="cartao">
          <FormResidente r={data as Residente} />
        </div>
      </main>
    </>
  );
}
