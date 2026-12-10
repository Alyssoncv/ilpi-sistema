import { salvarModelo } from "@/app/admin/acoes";
import { DIAS_SEMANA } from "@/lib/tarefas";
import { NOMES_FOTO, NOMES_TURNO } from "@/lib/tipos";

export interface Modelo {
  id: string;
  titulo: string;
  instrucoes: string | null;
  area_id: string;
  turno: string | null;
  responsavel_id: string | null;
  residente_id: string | null;
  local: string | null;
  recorrencia: "diaria" | "semanal" | "unica";
  dias_semana: number[];
  data_unica: string | null;
  horarios: string[];
  tolerancia_min: number;
  exige_foto: string;
  ativo: boolean;
  alertar?: boolean;
}

interface Opcao {
  id: string;
  nome: string;
}

export default function FormModelo({
  m,
  areas,
  residentes,
  pessoas,
}: {
  m?: Modelo;
  areas: Opcao[];
  residentes: (Opcao & { quarto: string | null })[];
  pessoas: Opcao[];
}) {
  return (
    <form action={salvarModelo} className="grid gap-4 sm:grid-cols-2">
      {m && <input type="hidden" name="id" value={m.id} />}
      <label className="sm:col-span-2">
        <span className="rotulo">O que fazer</span>
        <input name="titulo" className="campo" defaultValue={m?.titulo} placeholder="Ex.: Banho" required />
      </label>
      <label className="sm:col-span-2">
        <span className="rotulo">Instruções (opcional)</span>
        <textarea name="instrucoes" className="campo min-h-20" defaultValue={m?.instrucoes ?? ""} />
      </label>
      <label>
        <span className="rotulo">Área</span>
        <select name="area_id" className="campo" defaultValue={m?.area_id} required>
          <option value="">Escolha</option>
          {areas.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="rotulo">Turno</span>
        <select name="turno" className="campo" defaultValue={m?.turno ?? ""}>
          <option value="">Qualquer turno</option>
          {Object.entries(NOMES_TURNO).map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="rotulo">Pessoa específica (opcional)</span>
        <select name="responsavel_id" className="campo" defaultValue={m?.responsavel_id ?? ""}>
          <option value="">Qualquer pessoa da área</option>
          {pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span className="rotulo">Local (opcional)</span>
        <input name="local" className="campo" defaultValue={m?.local ?? ""} placeholder="Ex.: Cozinha, Quarto 4" />
      </label>

      {m ? (
        <label className="sm:col-span-2">
          <span className="rotulo">Residente</span>
          <select name="residente_id" className="campo" defaultValue={m.residente_id ?? ""}>
            <option value="">Nenhum</option>
            {residentes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nome}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <fieldset className="sm:col-span-2">
          <legend className="rotulo">Residentes (opcional: cria uma tarefa para cada um marcado)</legend>
          <div className="grid max-h-56 grid-cols-1 gap-1 overflow-y-auto rounded-lg border border-slate-200 p-2 sm:grid-cols-2">
            {residentes.map((r) => (
              <label key={r.id} className="flex items-center gap-2 py-1">
                <input type="checkbox" name="residente_ids" value={r.id} className="h-5 w-5" />
                <span>
                  {r.nome}
                  {r.quarto && <span className="text-slate-500"> · Q{r.quarto}</span>}
                </span>
              </label>
            ))}
            {!residentes.length && <p className="text-sm text-slate-500">Cadastre residentes primeiro.</p>}
          </div>
        </fieldset>
      )}

      <label>
        <span className="rotulo">Repetição</span>
        <select name="recorrencia" className="campo" defaultValue={m?.recorrencia ?? "diaria"}>
          <option value="diaria">Todo dia</option>
          <option value="semanal">Em dias da semana</option>
          <option value="unica">Uma vez só</option>
        </select>
      </label>
      <label>
        <span className="rotulo">Horários (separe por vírgula)</span>
        <input
          name="horarios"
          className="campo"
          defaultValue={m?.horarios.map((h) => h.slice(0, 5)).join(", ")}
          placeholder="07:30, 13:00"
          required
        />
      </label>
      <fieldset>
        <legend className="rotulo">Dias da semana (se &quot;em dias da semana&quot;)</legend>
        <div className="flex flex-wrap gap-2">
          {DIAS_SEMANA.map((d, i) => (
            <label key={d} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1">
              <input type="checkbox" name="dias_semana" value={i} defaultChecked={m?.dias_semana.includes(i)} />
              {d}
            </label>
          ))}
        </div>
      </fieldset>
      <label>
        <span className="rotulo">Data (se &quot;uma vez só&quot;)</span>
        <input type="date" name="data_unica" className="campo" defaultValue={m?.data_unica ?? ""} />
      </label>
      <label>
        <span className="rotulo">Tolerância depois do horário (minutos)</span>
        <input
          type="number"
          name="tolerancia_min"
          className="campo"
          min={0}
          max={1440}
          defaultValue={m?.tolerancia_min ?? 60}
        />
      </label>
      <label>
        <span className="rotulo">Evidência</span>
        <select name="exige_foto" className="campo" defaultValue={m?.exige_foto ?? "uma"}>
          {Object.entries(NOMES_FOTO).map(([v, n]) => (
            <option key={v} value={v}>
              {n}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 sm:col-span-2">
        <input type="checkbox" name="alertar" defaultChecked={m?.alertar ?? false} className="h-5 w-5" />
        <span>Enviar alerta no celular no horário da tarefa</span>
      </label>
      {m ? (
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" name="ativo" defaultChecked={m.ativo} className="h-5 w-5" />
          <span>Ativo (desmarque para parar de gerar esta tarefa)</span>
        </label>
      ) : (
        <label className="flex items-center gap-2 sm:col-span-2">
          <input type="checkbox" name="gerar_hoje" className="h-5 w-5" />
          <span>Criar já as tarefas de hoje</span>
        </label>
      )}
      <button className="botao sm:col-span-2">{m ? "Salvar alterações" : "Criar"}</button>
    </form>
  );
}
