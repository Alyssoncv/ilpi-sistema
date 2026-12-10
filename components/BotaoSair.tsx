"use client";
import { supabaseNavegador } from "@/lib/supabase/client";
import { listar } from "@/lib/offline/fila";
import { LogOut } from "lucide-react";

export default function BotaoSair({ icone = false }: { icone?: boolean }) {
  async function sair() {
    const pendentes = await listar().catch(() => []);
    if (pendentes.length && !confirm(`Há ${pendentes.length} registro(s) ainda não enviados. Se sair, eles continuam no celular e serão enviados no próximo login. Sair mesmo assim?`)) return;
    await supabaseNavegador().auth.signOut();
    window.location.href = "/login";
  }
  if (icone)
    return (
      <button
        type="button"
        onClick={sair}
        title="Sair"
        aria-label="Sair"
        className="inline-grid size-9 place-items-center rounded-lg border border-white/10 text-[var(--menu-texto)] hover:bg-white/5 hover:text-[#fff]"
      >
        <LogOut size={18} />
      </button>
    );
  return (
    <button onClick={sair} className="rounded-lg px-2 py-1 font-medium text-slate-700 underline">
      Sair
    </button>
  );
}
