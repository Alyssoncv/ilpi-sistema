"use client";
import { useEffect, useState } from "react";
import { adicionar } from "@/lib/offline/fila";
import { comprimirFoto } from "@/lib/fotos";
import { fotosNecessarias, horaLocal, validarRegistro } from "@/lib/tarefas";
import { NOMES_STATUS, type Resultado, type Tarefa, type TipoEvidencia } from "@/lib/tipos";

const NOMES_TIPO: Record<TipoEvidencia, string> = {
  unica: "Foto",
  antes: "Foto de antes",
  depois: "Foto de depois",
};

interface Props {
  tarefa: Tarefa & { motivo_devolucao?: string | null };
  perfilId: string;
  jaRegistrada: boolean;
  aoVoltar: () => void;
  aoRegistrar: () => void;
}

export default function RegistrarTarefa({ tarefa, perfilId, jaRegistrada, aoVoltar, aoRegistrar }: Props) {
  const [resultado, setResultado] = useState<Resultado>("realizada");
  const [observacao, setObservacao] = useState("");
  const [fotos, setFotos] = useState<Partial<Record<TipoEvidencia, Blob>>>({});
  const [previas, setPrevias] = useState<Partial<Record<TipoEvidencia, string>>>({});
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const tipos = fotosNecessarias(tarefa.exige_foto);

  useEffect(() => () => Object.values(previas).forEach((u) => u && URL.revokeObjectURL(u)), [previas]);

  async function escolherFoto(tipo: TipoEvidencia, arquivo: File | undefined) {
    if (!arquivo) return;
    const blob = await comprimirFoto(arquivo);
    setFotos((f) => ({ ...f, [tipo]: blob }));
    setPrevias((p) => {
      if (p[tipo]) URL.revokeObjectURL(p[tipo]!);
      return { ...p, [tipo]: URL.createObjectURL(blob) };
    });
  }

  async function salvar() {
    const tiposComFoto = Object.keys(fotos) as TipoEvidencia[];
    const msg = validarRegistro(tarefa.exige_foto, resultado, tiposComFoto, observacao);
    if (msg) {
      setErro(msg);
      return;
    }
    setSalvando(true);
    try {
      await adicionar({
        client_id: crypto.randomUUID(),
        perfil_id: perfilId,
        tarefa_id: tarefa.id,
        titulo: tarefa.titulo,
        resultado,
        observacao: observacao.trim(),
        executado_em: new Date().toISOString(),
        fotos: resultado === "realizada" ? tipos.map((tipo) => ({ tipo, blob: fotos[tipo]! })) : [],
      });
      aoRegistrar();
    } catch {
      setErro("Não foi possível guardar no celular. Verifique se há espaço livre e tente de novo.");
      setSalvando(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4 pb-16">
      <button onClick={aoVoltar} className="text-sm font-semibold text-teal-800">
        ← Voltar
      </button>
      <div className="cartao space-y-2">
        <div className="flex items-start justify-between gap-3">
          <h1 className="text-xl font-bold">{tarefa.titulo}</h1>
          <span className="text-lg font-bold tabular-nums">{horaLocal(tarefa.prazo)}</span>
        </div>
        {(tarefa.residente || tarefa.local) && (
          <p className="text-slate-700">
            {[tarefa.residente?.nome, tarefa.residente?.quarto && `Quarto ${tarefa.residente.quarto}`, tarefa.local]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
        {tarefa.instrucoes && <p className="whitespace-pre-line text-slate-700">{tarefa.instrucoes}</p>}
        {tarefa.status === "devolvida" && (
          <p className="rounded-lg bg-amber-50 p-3 text-amber-900">
            <strong>Devolvida pelo supervisor.</strong> {tarefa.motivo_devolucao}
          </p>
        )}
      </div>

      {jaRegistrada ? (
        <p className="cartao text-center text-slate-700">{NOMES_STATUS[tarefa.status]}. Nada mais a fazer aqui.</p>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <button
              className={resultado === "realizada" ? "botao" : "botao-secundario"}
              onClick={() => setResultado("realizada")}
            >
              Fiz a tarefa
            </button>
            <button
              className={resultado === "nao_realizada" ? "botao-perigo" : "botao-secundario"}
              onClick={() => setResultado("nao_realizada")}
            >
              Não consegui
            </button>
          </div>

          {resultado === "realizada" &&
            tipos.map((tipo) => (
              <label key={tipo} className="cartao block cursor-pointer text-center">
                <span className="rotulo">{NOMES_TIPO[tipo]}</span>
                {previas[tipo] ? (
                  <img src={previas[tipo]} alt={NOMES_TIPO[tipo]} className="mx-auto max-h-72 rounded-lg" />
                ) : (
                  <span className="botao-secundario w-full">Tirar foto</span>
                )}
                {previas[tipo] && <span className="mt-2 block text-sm text-teal-800 underline">Tirar outra</span>}
                {/* capture abre direto a câmera; a foto não vai para a galeria do celular */}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => escolherFoto(tipo, e.target.files?.[0])}
                />
              </label>
            ))}

          <label className="block">
            <span className="rotulo">
              {resultado === "nao_realizada" ? "Por que não foi possível? (obrigatório)" : "Observação (opcional)"}
            </span>
            <textarea
              className="campo min-h-24"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder={resultado === "nao_realizada" ? "Ex.: residente recusou, faltou material" : ""}
            />
          </label>

          {erro && <p className="rounded-lg bg-rose-50 p-3 text-rose-800">{erro}</p>}
          <button className="botao w-full" onClick={salvar} disabled={salvando}>
            {salvando ? "Guardando..." : "Registrar"}
          </button>
          <p className="text-center text-xs text-slate-500">
            O registro fica guardado no celular e é enviado assim que houver internet.
          </p>
        </div>
      )}
    </main>
  );
}
