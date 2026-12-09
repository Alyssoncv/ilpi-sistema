"use client";
import { supabaseNavegador } from "@/lib/supabase/client";
import { listar } from "@/lib/offline/fila";

export default function BotaoSair() {
  async function sair() {
    const pendentes = await listar().catch(() => []);
    if (pendentes.length && !confirm(`Há ${pendentes.length} registro(s) ainda não enviados. Se sair, eles continuam no celular e serão enviados no próximo login. Sair mesmo assim?`)) return;
    await supabaseNavegador().auth.signOut();
    window.location.href = "/login";
  }
  return (
    <button onClick={sair} className="rounded-lg px-2 py-1 font-medium text-slate-700 underline">
      Sair
    </button>
  );
}
