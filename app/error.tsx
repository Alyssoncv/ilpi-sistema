"use client";

export default function Erro({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-bold">Não foi possível carregar esta tela</h1>
      <p className="text-slate-600">Pode ser a conexão com a internet. Seu login continua ativo.</p>
      <button className="botao" onClick={reset}>
        Tentar de novo
      </button>
    </main>
  );
}
