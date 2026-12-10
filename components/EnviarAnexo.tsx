"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { registrarAnexo } from "@/app/agenda/acoes";
import { comprimirFoto } from "@/lib/fotos";
import { supabaseNavegador } from "@/lib/supabase/client";

/** Envia foto ou PDF (pedido, receita, resultado) direto do navegador para o armazenamento privado. */
export default function EnviarAnexo({ consultaId }: { consultaId: string }) {
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [descricao, setDescricao] = useState("");
  const [estado, setEstado] = useState<"parado" | "enviando">("parado");
  const [erro, setErro] = useState<string | null>(null);
  const router = useRouter();

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    if (!arquivo) return;
    setErro(null);
    setEstado("enviando");
    try {
      const pdf = arquivo.type === "application/pdf";
      const corpo: Blob = pdf ? arquivo : await comprimirFoto(arquivo, 2200, 0.85);
      if (corpo.size > 10 * 1024 * 1024) throw new Error("Arquivo maior que 10 MB.");
      const caminho = `consultas/${consultaId}/${crypto.randomUUID()}.${pdf ? "pdf" : "jpg"}`;
      const { error } = await supabaseNavegador()
        .storage.from("documentos")
        .upload(caminho, corpo, { contentType: pdf ? "application/pdf" : "image/jpeg" });
      if (error) throw new Error(error.message);
      const r = await registrarAnexo(consultaId, caminho, descricao);
      if (r.erro) throw new Error(r.erro);
      setArquivo(null);
      setDescricao("");
      (e.target as HTMLFormElement).reset();
      router.refresh();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Falha ao enviar.");
    } finally {
      setEstado("parado");
    }
  }

  return (
    <form onSubmit={enviar} data-sem-retorno className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
      <label>
        <span className="rotulo">Foto ou PDF</span>
        <input
          type="file"
          accept="image/*,application/pdf"
          className="campo"
          onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
          required
        />
      </label>
      <label>
        <span className="rotulo">Descrição</span>
        <input
          className="campo"
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
          placeholder="Ex.: pedido de exame, receita"
        />
      </label>
      <button className="botao" disabled={!arquivo || estado === "enviando"}>
        {estado === "enviando" ? "Enviando..." : "Anexar"}
      </button>
      {erro && <p className="rounded-lg bg-rose-50 p-3 text-rose-800 sm:col-span-3">{erro}</p>}
    </form>
  );
}
