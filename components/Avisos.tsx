export default function Avisos({ aviso, erro }: { aviso?: string; erro?: string }) {
  return (
    <>
      {aviso && <p className="rounded-lg bg-emerald-50 p-3 text-emerald-900">{aviso}</p>}
      {erro && <p className="rounded-lg bg-rose-50 p-3 text-rose-800">{erro}</p>}
    </>
  );
}
