"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { criarDocumento } from "@/app/documentos/acoes";
import { TIPOS_DOCUMENTO, validadeSugerida } from "@/lib/documentos";
import { comprimirFoto } from "@/lib/fotos";
import { supabaseNavegador } from "@/lib/supabase/client";

type Base = { id: string; tipo: string; nome: string; numero: string | null; orgao: string | null } | null;

/** Cadastro ou renovação de documento, com foto ou PDF enviado direto para o armazenamento privado. */
export default function NovoDocumento({ renovar, hoje }: { renovar: Base; hoje: string }) {
  const [tipo, setTipo] = useState(renovar?.tipo ?? "");
  const [nome, setNome] = useState(renovar?.nome ?? "");
  const [emitido, setEmitido] = useState(hoje);
  const [validade, setValidade] = useState(renovar ? (validadeSugerida(renovar.tipo, hoje) ?? "") : "");
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [estado, setEstado] = useState<"parado" | "enviando">("parado");
  const [erro, setErro] = useState<string | null>(null);
  const router = useRouter();

  function mudarTipo(t: string) {
    setTipo(t);
    const nomeTipo = TIPOS_DOCUMENTO.find((x) => x.id === t)?.nome ?? "";
    if (!nome || TIPOS_DOCUMENTO.some((x) => x.nome === nome)) setNome(t === "outro" || t === "equipe" ? "" : nomeTipo);
    setValidade(validadeSugerida(t, emitido) ?? "");
  }
  function mudarEmissao(d: string) {
    setEmitido(d);
    const v = validadeSugerida(tipo, d);
    if (v) setValidade(v);
  }

  async function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setErro(null);
    setEstado("enviando");
    try {
      let caminho: string | null = null;
      if (arquivo) {
        const pdf = arquivo.type === "application/pdf";
        const corpo: Blob = pdf ? arquivo : await comprimirFoto(arquivo, 2200, 0.85);
        if (corpo.size > 10 * 1024 * 1024) throw new Error("Arquivo maior que 10 MB.");
        caminho = `docs/${crypto.randomUUID()}.${pdf ? "pdf" : "jpg"}`;
        const { error } = await supabaseNavegador().storage.from("institucional").upload(caminho, corpo, { contentType: pdf ? "application/pdf" : "image/jpeg" });
        if (error) throw new Error(error.message);
      }
      const r = await criarDocumento({
        tipo,
        nome,
        numero: String(f.get("numero") ?? ""),
        orgao: String(f.get("orgao") ?? ""),
        emitido_em: emitido,
        validade,
        observacao: String(f.get("observacao") ?? ""),
        arquivo: caminho,
        renovado_de: renovar?.id ?? null,
      });
      if (r.erro) throw new Error(r.erro);
      router.push("/documentos?aviso=" + encodeURIComponent(renovar ? "Documento renovado." : "Documento cadastrado."));
      router.refresh();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Falha ao salvar.");
      setEstado("parado");
    }
  }

  return (
    <form onSubmit={enviar} data-sem-retorno className="cartao grid gap-3 sm:grid-cols-2">
      <h2 className="text-lg font-bold sm:col-span-2">{renovar ? `Renovar: ${renovar.nome}` : "Novo documento"}</h2>
      <label>
        <span className="rotulo">Tipo</span>
        <select className="campo" value={tipo} onChange={(e) => mudarTipo(e.target.value)} required>
          <option value="" disabled>
            Escolha
          </option>
          {TIPOS_DOCUMENTO.map((t) => (
            <option key={t.id} value={t.id}>{t.nome}</option>
          ))}
        </select>
      </label>
      <label>
        <span className="rotulo">Nome</span>
        <input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} required placeholder="Ex.: Licença sanitária 2027" />
      </label>
      <label>
        <span className="rotulo">Número ou protocolo</span>
        <input name="numero" className="campo" defaultValue={renovar?.numero ?? ""} />
      </label>
      <label>
        <span className="rotulo">Órgão ou empresa</span>
        <input name="orgao" className="campo" defaultValue={renovar?.orgao ?? ""} placeholder="Ex.: Vigilância Sanitária de Senador Canedo" />
      </label>
      <label>
        <span className="rotulo">Emitido em</span>
        <input type="date" className="campo" value={emitido} max={hoje} onChange={(e) => mudarEmissao(e.target.value)} />
      </label>
      <label>
        <span className="rotulo">Válido até (vazio = sem validade)</span>
        <input type="date" className="campo" value={validade} onChange={(e) => setValidade(e.target.value)} />
      </label>
      <label>
        <span className="rotulo">Arquivo (foto ou PDF)</span>
        <input type="file" accept="image/*,application/pdf" className="campo" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
      </label>
      <label>
        <span className="rotulo">Observação</span>
        <input name="observacao" className="campo" />
      </label>
      <button className="botao sm:col-span-2 sm:justify-self-start" disabled={estado === "enviando"}>
        {estado === "enviando" ? "Salvando..." : "Salvar"}
      </button>
      {erro && <p className="rounded-lg bg-rose-50 p-3 text-rose-800 sm:col-span-2">{erro}</p>}
    </form>
  );
}
