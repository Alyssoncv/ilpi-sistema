import { salvarResidente } from "@/app/admin/acoes";

export interface Residente {
  id: string;
  nome: string;
  data_nascimento: string | null;
  quarto: string | null;
  grau_dependencia: number | null;
  alergias: string | null;
  diagnosticos?: string | null;
  plano_saude?: string | null;
  cartao_sus?: string | null;
  responsavel_nome: string | null;
  responsavel_telefone: string | null;
  autoriza_foto: boolean;
  observacoes: string | null;
  ativo: boolean;
  saida_tipo?: string | null;
  saida_data?: string | null;
  saida_obs?: string | null;
}

export default function FormResidente({ r }: { r?: Residente }) {
  return (
    <form action={salvarResidente} className="grid gap-3 sm:grid-cols-2">
      {r && <input type="hidden" name="id" value={r.id} />}
      <label className="sm:col-span-2">
        <span className="rotulo">Nome</span>
        <input name="nome" className="campo" defaultValue={r?.nome} required />
      </label>
      <label>
        <span className="rotulo">Data de nascimento</span>
        <input name="data_nascimento" type="date" className="campo" defaultValue={r?.data_nascimento ?? ""} />
      </label>
      <label>
        <span className="rotulo">Quarto</span>
        <input name="quarto" className="campo" defaultValue={r?.quarto ?? ""} />
      </label>
      <label>
        <span className="rotulo">Grau de dependência (RDC 502)</span>
        <select name="grau_dependencia" className="campo" defaultValue={r?.grau_dependencia ?? ""}>
          <option value="">Não avaliado</option>
          <option value="1">Grau I: independente</option>
          <option value="2">Grau II: dependência em até 3 atividades</option>
          <option value="3">Grau III: dependência total ou cognitiva</option>
        </select>
      </label>
      <label>
        <span className="rotulo">Alergias</span>
        <input name="alergias" className="campo" defaultValue={r?.alergias ?? ""} />
      </label>
      <label>
        <span className="rotulo">Doenças / diagnósticos</span>
        <input name="diagnosticos" className="campo" defaultValue={r?.diagnosticos ?? ""} placeholder="Ex.: hipertensão, diabetes, Alzheimer" />
      </label>
      <label>
        <span className="rotulo">Plano de saúde</span>
        <input name="plano_saude" className="campo" defaultValue={r?.plano_saude ?? ""} />
      </label>
      <label>
        <span className="rotulo">Cartão SUS</span>
        <input name="cartao_sus" className="campo" defaultValue={r?.cartao_sus ?? ""} inputMode="numeric" />
      </label>
      <label>
        <span className="rotulo">Responsável</span>
        <input name="responsavel_nome" className="campo" defaultValue={r?.responsavel_nome ?? ""} />
      </label>
      <label>
        <span className="rotulo">Telefone do responsável</span>
        <input name="responsavel_telefone" type="tel" className="campo" defaultValue={r?.responsavel_telefone ?? ""} />
      </label>
      <label className="sm:col-span-2">
        <span className="rotulo">Observações</span>
        <textarea name="observacoes" className="campo min-h-20" defaultValue={r?.observacoes ?? ""} />
      </label>
      <label className="flex items-center gap-2 sm:col-span-2">
        <input type="checkbox" name="autoriza_foto" defaultChecked={r?.autoriza_foto} className="h-5 w-5" />
        <span>Termo de autorização de imagem assinado (residente ou responsável)</span>
      </label>
      {r && (
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" name="ativo" defaultChecked={r.ativo} className="h-5 w-5" />
          <span>Residente ativo (as tarefas dele deixam de ser geradas quando desmarcado)</span>
        </label>
      )}
      {r && (
        <fieldset className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:col-span-2 sm:grid-cols-3">
          <legend className="px-1 text-sm font-semibold">Saída do residente (entra nos indicadores da RDC 502)</legend>
          <label>
            <span className="rotulo">Motivo</span>
            <select name="saida_tipo" className="campo" defaultValue={r.saida_tipo ?? ""}>
              <option value="">Continua na casa</option>
              <option value="obito">Óbito</option>
              <option value="alta">Alta / volta para a família</option>
              <option value="transferencia">Transferência</option>
            </select>
          </label>
          <label>
            <span className="rotulo">Data</span>
            <input type="date" name="saida_data" className="campo" defaultValue={r.saida_data ?? ""} />
          </label>
          <label>
            <span className="rotulo">Observação</span>
            <input name="saida_obs" className="campo" defaultValue={r.saida_obs ?? ""} placeholder="Ex.: hospital, causa informada" />
          </label>
          <p className="text-xs text-slate-500 sm:col-span-3">Ao informar a saída, o residente fica inativo.</p>
        </fieldset>
      )}
      <button className="botao sm:col-span-2">{r ? "Salvar alterações" : "Cadastrar residente"}</button>
    </form>
  );
}
