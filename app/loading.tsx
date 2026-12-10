import { cookies } from "next/headers";

/** Esboço da tela enquanto os dados chegam (em vez de a tela ficar parada). */
export default async function Carregando() {
  const menu = (await cookies()).get("ilpi_menu")?.value;
  const conteudo = (
    <main className="mx-auto max-w-5xl space-y-5 p-4 pb-16" aria-busy="true" aria-label="Carregando">
      <div className="space-y-2">
        <div className="esboco h-7 w-56" />
        <div className="esboco h-4 w-80 max-w-full" />
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="cartao space-y-3">
            <div className="esboco h-4 w-24" />
            <div className="esboco h-7 w-16" />
          </div>
        ))}
      </div>
      <div className="cartao space-y-3">
        {[90, 75, 82, 60, 70].map((w, i) => (
          <div key={i} className="esboco h-4" style={{ width: `${w}%` }} />
        ))}
      </div>
    </main>
  );
  if (menu === "lateral") {
    return (
      <div className="md:pl-60">
        <div className="sticky top-0 z-20 h-14 bg-[var(--menu)] md:hidden" />
        <div className="fixed inset-y-0 left-0 hidden w-60 bg-[var(--menu)] md:block" />
        {conteudo}
      </div>
    );
  }
  if (menu === "abas") {
    return (
      <>
        <div className="h-[6.5rem] bg-[var(--menu)]" />
        {conteudo}
      </>
    );
  }
  return conteudo;
}
