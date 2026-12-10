import type { Contato } from "@/lib/familia";

/** Formulário que abre o WhatsApp (nova aba) com o texto editável, para o contato escolhido. */
export default function FormMensagem({
  titulo,
  ajuda,
  tipo,
  texto,
  contatos,
  residenteId,
  registroId,
}: {
  titulo: string;
  ajuda?: string;
  tipo: string;
  texto: string;
  contatos: Contato[];
  residenteId?: string;
  registroId?: string;
}) {
  return (
    <form action="/familia/enviar" method="get" target="_blank" className="cartao space-y-3">
      <div>
        <h2 className="text-lg font-bold">{titulo}</h2>
        {ajuda && <p className="text-sm text-slate-600">{ajuda}</p>}
      </div>
      <input type="hidden" name="tipo" value={tipo} />
      {residenteId && <input type="hidden" name="r" value={residenteId} />}
      {registroId && <input type="hidden" name="reg" value={registroId} />}
      <textarea name="texto" rows={Math.max(4, Math.min(14, Math.ceil(texto.length / 38) + 1))} className="campo" defaultValue={texto} required />
      {contatos.length === 0 ? (
        <p className="text-sm text-rose-700">Nenhum telefone de família cadastrado (cadastro do residente ou ficha de admissão).</p>
      ) : (
        <fieldset className="flex flex-wrap gap-3 text-sm">
          <legend className="rotulo">Enviar para</legend>
          {contatos.map((c, i) => (
            <label key={c.telefone} className="flex items-center gap-2">
              <input type="radio" name="para" value={`${c.telefone}|${c.nome}`} defaultChecked={i === 0} className="h-5 w-5" />
              <span>
                {c.nome}
                {c.parentesco && <span className="text-slate-500"> ({c.parentesco})</span>} · {c.telefone}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <button className="botao" disabled={contatos.length === 0}>
        Abrir no WhatsApp
      </button>
    </form>
  );
}
