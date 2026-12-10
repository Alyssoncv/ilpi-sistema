"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { importarCardapio } from "@/app/cardapio/acoes";
import { supabaseNavegador } from "@/lib/supabase/client";

/** Envia o PDF do cardápio e abre a tela de conferência com o que foi lido. */
export default function EnviarCardapio({ semanas }: { semanas: { valor: string; nome: string }[] }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [semana, setSemana] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const router = useRouter();

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!arquivo) return;
    setErro(null);
    setEnviando(true);
    try {
      if (arquivo.type && arquivo.type !== "application/pdf") throw new Error("Envie o cardápio em PDF.");
      if (arquivo.size > 10 * 1024 * 1024) throw new Error("Arquivo maior que 10 MB.");
      const caminho = `cardapios/${crypto.randomUUID()}.pdf`;
      const { error } = await supabaseNavegador()
        .storage.from("documentos")
        .upload(caminho, arquivo, { contentType: "application/pdf" });
      if (error) throw new Error(error.message);
      const r = await importarCardapio(caminho, semana);
      if (r.erro || !r.id) throw new Error(r.erro ?? "Falha ao ler o cardápio.");
      router.push(`/cardapio/${r.id}?aviso=${encodeURIComponent(r.aviso ?? "")}`);
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Falha ao enviar.");
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} data-sem-retorno className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <label>
        <span className="rotulo">PDF do cardápio</span>
        <input type="file" accept="application/pdf" className="campo" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} required />
      </label>
      <label>
        <span className="rotulo">Semana</span>
        <select className="campo" value={semana} onChange={(e) => setSemana(e.target.value)}>
          <option value="">Pegar a data do PDF</option>
          {semanas.map((s) => (
            <option key={s.valor} value={s.valor}>
              {s.nome}
            </option>
          ))}
        </select>
      </label>
      <button className="botao" disabled={!arquivo || enviando}>
        {enviando ? "Lendo..." : "Enviar e conferir"}
      </button>
      {erro && <p className="rounded-lg bg-rose-50 p-3 text-rose-800 sm:col-span-3">{erro}</p>}
    </form>
  );
}
