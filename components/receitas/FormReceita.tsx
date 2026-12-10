"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { salvarReceita, type ItemReceita } from "@/app/receitas/acoes";
import { comprimirFoto } from "@/lib/fotos";
import { NOMES_CONTROLE, VIAS } from "@/lib/medicacao";
import { supabaseNavegador } from "@/lib/supabase/client";

const VAZIO: ItemReceita = {
  medicamento: "",
  apresentacao: "",
  dose: "",
  via: "oral",
  horarios: "",
  se_necessario: false,
  indicacao: "",
  inicio: "",
  fim: "",
  controle: "nenhum",
  instrucoes: "",
};

/** Cadastro de uma receita (foto + remédios). Cada remédio vai para a aprovação da enfermeira. */
export default function FormReceita({ residenteId, consultaId }: { residenteId: string; consultaId?: string }) {
  const router = useRouter();
  const [medico, setMedico] = useState("");
  const [crm, setCrm] = useState("");
  const [dataReceita, setDataReceita] = useState("");
  const [observacoes, setObservacoes] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [itens, setItens] = useState<ItemReceita[]>([{ ...VAZIO }]);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function mudar(i: number, campo: keyof ItemReceita, valor: string | boolean) {
    setItens((lista) => lista.map((it, j) => (j === i ? { ...it, [campo]: valor } : it)));
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    try {
      const caminhos: string[] = [];
      for (const arq of arquivos) {
        const pdf = arq.type === "application/pdf";
        const corpo: Blob = pdf ? arq : await comprimirFoto(arq, 2200, 0.85);
        if (corpo.size > 10 * 1024 * 1024) throw new Error("Arquivo maior que 10 MB.");
        const caminho = `receitas/${residenteId}/${crypto.randomUUID()}.${pdf ? "pdf" : "jpg"}`;
        const { error } = await supabaseNavegador()
          .storage.from("documentos")
          .upload(caminho, corpo, { contentType: pdf ? "application/pdf" : "image/jpeg" });
        if (error) throw new Error(`Foto da receita: ${error.message}`);
        caminhos.push(caminho);
      }
      const r = await salvarReceita({
        residente_id: residenteId,
        medico,
        crm,
        data_receita: dataReceita,
        consulta_id: consultaId ?? "",
        observacoes,
        arquivos: caminhos,
        itens,
      });
      if (r.erro) throw new Error(r.erro);
      router.push(`/receitas/${residenteId}?aviso=${encodeURIComponent("Receita cadastrada. Aguardando aprovação da enfermeira.")}`);
      router.refresh();
    } catch (err) {
      setErro(err instanceof Error ? err.message : "Não foi possível salvar.");
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={enviar} data-sem-retorno className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label>
          <span className="rotulo">Médico</span>
          <input className="campo" value={medico} onChange={(e) => setMedico(e.target.value)} />
        </label>
        <label>
          <span className="rotulo">CRM</span>
          <input className="campo" value={crm} onChange={(e) => setCrm(e.target.value)} />
        </label>
        <label>
          <span className="rotulo">Data da receita</span>
          <input type="date" className="campo" value={dataReceita} onChange={(e) => setDataReceita(e.target.value)} />
        </label>
        <label className="sm:col-span-3">
          <span className="rotulo">Foto ou PDF da receita</span>
          <input
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="campo"
            onChange={(e) => setArquivos([...(e.target.files ?? [])])}
          />
          <span className="mt-1 block text-xs text-slate-500">A enfermeira confere a foto antes de aprovar. Controlados: guarde a via original.</span>
        </label>
      </div>

      {itens.map((it, i) => (
        <fieldset key={i} className="space-y-3 rounded-xl border border-slate-200 p-3">
          <div className="flex items-center justify-between">
            <legend className="font-semibold">Remédio {i + 1}</legend>
            {itens.length > 1 && (
              <button type="button" className="text-sm text-rose-700 underline" onClick={() => setItens((l) => l.filter((_, j) => j !== i))}>
                Tirar
              </button>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="rotulo">Nome do remédio</span>
              <input className="campo" value={it.medicamento} onChange={(e) => mudar(i, "medicamento", e.target.value)} placeholder="Ex.: Losartana" required />
            </label>
            <label>
              <span className="rotulo">Apresentação</span>
              <input className="campo" value={it.apresentacao} onChange={(e) => mudar(i, "apresentacao", e.target.value)} placeholder="Ex.: 50 mg comprimido" />
            </label>
            <label>
              <span className="rotulo">Dose</span>
              <input className="campo" value={it.dose} onChange={(e) => mudar(i, "dose", e.target.value)} placeholder="Ex.: 1 comprimido, 20 gotas" required />
            </label>
            <label>
              <span className="rotulo">Via</span>
              <select className="campo" value={it.via} onChange={(e) => mudar(i, "via", e.target.value)}>
                {VIAS.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2 sm:col-span-2">
              <input type="checkbox" className="h-5 w-5" checked={it.se_necessario} onChange={(e) => mudar(i, "se_necessario", e.target.checked)} />
              Se necessário (sem horário fixo)
            </label>
            {it.se_necessario ? (
              <label className="sm:col-span-2">
                <span className="rotulo">Quando dar</span>
                <input className="campo" value={it.indicacao} onChange={(e) => mudar(i, "indicacao", e.target.value)} placeholder="Ex.: dor ou febre acima de 37,8; até 4 vezes ao dia" />
              </label>
            ) : (
              <label className="sm:col-span-2">
                <span className="rotulo">Horários</span>
                <input className="campo" value={it.horarios} onChange={(e) => mudar(i, "horarios", e.target.value)} placeholder="Ex.: 08:00, 20:00" inputMode="numeric" />
              </label>
            )}
            <label>
              <span className="rotulo">Começa em</span>
              <input type="date" className="campo" value={it.inicio} onChange={(e) => mudar(i, "inicio", e.target.value)} />
              <span className="mt-1 block text-xs text-slate-500">Vazio: hoje.</span>
            </label>
            <label>
              <span className="rotulo">Termina em</span>
              <input type="date" className="campo" value={it.fim} onChange={(e) => mudar(i, "fim", e.target.value)} />
              <span className="mt-1 block text-xs text-slate-500">Vazio: uso contínuo.</span>
            </label>
            <label>
              <span className="rotulo">Tipo de receita</span>
              <select className="campo" value={it.controle} onChange={(e) => mudar(i, "controle", e.target.value)}>
                {Object.entries(NOMES_CONTROLE).map(([v, n]) => (
                  <option key={v} value={v}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="rotulo">Instruções</span>
              <input className="campo" value={it.instrucoes} onChange={(e) => mudar(i, "instrucoes", e.target.value)} placeholder="Ex.: em jejum, após o almoço" />
            </label>
          </div>
        </fieldset>
      ))}

      <button type="button" className="botao-secundario w-full" onClick={() => setItens((l) => [...l, { ...VAZIO }])}>
        + Outro remédio desta receita
      </button>

      <label className="block">
        <span className="rotulo">Observações</span>
        <input className="campo" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
      </label>

      {erro && <p className="rounded-lg bg-rose-50 p-3 text-rose-800">{erro}</p>}
      <button className="botao w-full" disabled={enviando}>
        {enviando ? "Salvando..." : "Cadastrar receita"}
      </button>
    </form>
  );
}
