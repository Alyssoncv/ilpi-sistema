export default function Offline() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-bold">Sem internet</h1>
      <p className="text-slate-600">
        Abra o app uma vez com internet para que ele funcione depois sem conexão. Suas tarefas já
        registradas continuam guardadas no celular.
      </p>
      <a className="botao" href="/tarefas">
        Tentar de novo
      </a>
    </main>
  );
}
