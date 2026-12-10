import { salvarConsulta } from "@/app/agenda/acoes";
import { isoParaCampoDataHora, NOMES_STATUS_CONSULTA, NOMES_TIPO_CONSULTA } from "@/lib/agenda";

export interface Consulta {
  id: string;
  residente_id: string;
  tipo: string;
  descricao: string;
  profissional: string | null;
  local_tipo: "externa" | "na_ilpi";
  endereco: string | null;
  data_hora: string;
  saida_em: string | null;
  acompanhante_id: string | null;
  transporte: string | null;
  preparo: string | null;
  preparo_em: string | null;
  status: string;
  resultado: string | null;
}

interface Opcao {
  id: string;
  nome: string;
}

export default function FormConsulta({
  c,
  residentes,
  pessoas,
  pedido,
}: {
  c?: Consulta;
  residentes: Opcao[];
  pessoas: Opcao[];
  /** Pedido de exame da nutrição que está sendo marcado. */
  pedido?: { id: string; residente_id: string; descricao: string };
}) {
  return (
    <form action={salvarConsulta} className="grid gap-3 sm:grid-cols-2">
      {c && <input type="hidden" name="id" value={c.id} />}
      {pedido && <input type="hidden" name="pedido_id" value={pedido.id} />}
      <label>
        <span className="rotulo">Residente</span>
        <select name="residente_id" className="campo" defaultValue={c?.residente_id ?? pedido?.residente_id} required>
          <option value="">Escolha</option>
          {residentes.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nome}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="rotulo">Tipo</span>
        <select name="tipo" className="campo" defaultValue={c?.tipo ?? (pedido ? "exame" : "consulta")}>
          {Object.entries(NOMES_TIPO_CONSULTA).map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="rotulo">O quê</span>
        <input name="descricao" className="campo" defaultValue={c?.descricao ?? pedido?.descricao} placeholder="Ex.: Cardiologista, Hemograma" required />
      </label>
      <label>
        <span className="rotulo">Profissional (opcional)</span>
        <input name="profissional" className="campo" defaultValue={c?.profissional ?? ""} />
      </label>
      <label>
        <span className="rotulo">Onde</span>
        <select name="local_tipo" className="campo" defaultValue={c?.local_tipo ?? "externa"}>
          <option value="externa">Fora da ILPI (levar o residente)</option>
          <option value="na_ilpi">Na ILPI (profissional vem até aqui)</option>
        </select>
      </label>
      <label>
        <span className="rotulo">Data e hora</span>
        <input name="data_hora" type="datetime-local" className="campo" defaultValue={isoParaCampoDataHora(c?.data_hora ?? null)} required />
      </label>
      <label className="sm:col-span-2">
        <span className="rotulo">Endereço ou local (opcional)</span>
        <input name="endereco" className="campo" defaultValue={c?.endereco ?? ""} />
      </label>
      <label>
        <span className="rotulo">Saída da ILPI (se for fora; padrão: 1h antes)</span>
        <input name="saida_em" type="datetime-local" className="campo" defaultValue={isoParaCampoDataHora(c?.saida_em ?? null)} />
      </label>
      <label>
        <span className="rotulo">Quem acompanha</span>
        <select name="acompanhante_id" className="campo" defaultValue={c?.acompanhante_id ?? ""}>
          <option value="">A definir (vai para a área de consultas)</option>
          {pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="rotulo">Transporte (opcional)</span>
        <input name="transporte" className="campo" defaultValue={c?.transporte ?? ""} placeholder="Ex.: táxi, carro da ILPI, ambulância" />
      </label>
      <label>
        <span className="rotulo">Preparo (opcional)</span>
        <input name="preparo" className="campo" defaultValue={c?.preparo ?? ""} placeholder="Ex.: jejum de 8 horas" />
      </label>
      <label>
        <span className="rotulo">Início do preparo (cria uma tarefa)</span>
        <input name="preparo_em" type="datetime-local" className="campo" defaultValue={isoParaCampoDataHora(c?.preparo_em ?? null)} />
      </label>
      {c && (
        <>
          <label>
            <span className="rotulo">Situação</span>
            <select name="status" className="campo" defaultValue={c.status}>
              {Object.entries(NOMES_STATUS_CONSULTA).map(([v, n]) => (
                <option key={v} value={v}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2">
            <span className="rotulo">Resultado e orientações</span>
            <textarea name="resultado" className="campo min-h-28" defaultValue={c.resultado ?? ""} />
          </label>
        </>
      )}
      <button className="botao sm:col-span-2">{c ? "Salvar" : "Agendar"}</button>
      {!c && (
        <p className="text-xs text-slate-500 sm:col-span-2">
          Ao agendar, o sistema cria as tarefas de preparo e de acompanhamento para a equipe.
        </p>
      )}
    </form>
  );
}
