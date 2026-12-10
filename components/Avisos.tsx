"use client";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Confirmação depois de salvar: aviso flutuante no canto.
 * Verde ("Salvo") some sozinho em 4 segundos; vermelho (erro) fica até fechar.
 */
export default function Avisos(props: { aviso?: string; erro?: string }) {
  // Lido do endereço: assim a mesma mensagem aparece de novo quando se salva duas vezes seguidas.
  const busca = useSearchParams();
  const aviso = busca.get("aviso") ?? undefined;
  const erro = busca.get("erro") ?? undefined;
  const [visivel, setVisivel] = useState<{ aviso?: string; erro?: string }>({ aviso: aviso ?? props.aviso, erro: erro ?? props.erro });

  useEffect(() => {
    if (!aviso && !erro) return;
    setVisivel({ aviso, erro });
    // Tira o aviso do endereço, para não aparecer de novo ao atualizar a página.
    const url = new URL(location.href);
    url.searchParams.delete("aviso");
    url.searchParams.delete("erro");
    history.replaceState(history.state, "", url.pathname + url.search + url.hash);
    // Sem limpar o tempo ao tirar o aviso do endereço logo acima (isso muda o endereço e roda de novo).
    if (aviso && !erro) window.setTimeout(() => setVisivel((v) => (v.aviso === aviso ? { ...v, aviso: undefined } : v)), 4000);
  }, [aviso, erro]);

  if (!visivel.aviso && !visivel.erro) return null;
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-4 z-50 flex flex-col items-center gap-2 sm:inset-x-auto sm:right-6 sm:bottom-6 sm:items-end">
      {visivel.erro && (
        <div
          role="alert"
          className="aviso-flutuante pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border border-rose-300 border-l-4 border-l-rose-600 bg-white p-3.5 text-slate-900 shadow-xl"
        >
          <CircleAlert className="mt-0.5 shrink-0 text-rose-600" size={20} aria-hidden />
          <p className="flex-1 font-medium">{visivel.erro}</p>
          <button onClick={() => setVisivel((v) => ({ ...v, erro: undefined }))} aria-label="Fechar aviso" className="shrink-0 text-slate-500">
            <X size={18} />
          </button>
        </div>
      )}
      {visivel.aviso && (
        <div
          role="status"
          className="aviso-flutuante pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-xl border border-emerald-300 border-l-4 border-l-emerald-600 bg-white p-3.5 text-slate-900 shadow-xl"
        >
          <CircleCheck className="mt-0.5 shrink-0 text-emerald-600" size={20} aria-hidden />
          <p className="flex-1 font-semibold">{visivel.aviso}</p>
          <button onClick={() => setVisivel((v) => ({ ...v, aviso: undefined }))} aria-label="Fechar aviso" className="shrink-0 text-slate-500">
            <X size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
