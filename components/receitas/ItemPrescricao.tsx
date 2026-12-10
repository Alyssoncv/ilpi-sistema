import { NOMES_CONTROLE, NOMES_STATUS_PRESCRICAO, type Controle, type StatusPrescricao } from "@/lib/medicacao";
import { dataHoraLocal } from "@/lib/tarefas";
import { aprovarPrescricao, recusarPrescricao, suspenderPrescricao } from "@/app/receitas/acoes";

export interface Prescricao {
  id: string;
  receita_id: string | null;
  residente_id: string;
  medicamento: string;
  apresentacao: string | null;
  dose: string;
  via: string;
  horarios: string[];
  se_necessario: boolean;
  indicacao: string | null;
  inicio: string;
  fim: string | null;
  controle: Controle;
  instrucoes: string | null;
  status: StatusPrescricao;
  criado_em: string;
  aprovado_em: string | null;
  encerrado_em: string | null;
  motivo_encerramento: string | null;
  criador?: { nome: string } | null;
  aprovador?: { nome: string } | null;
  residente?: { nome: string; quarto: string | null; alergias: string | null } | null;
}

export const CAMPOS_PRESCRICAO =
  "*, criador:perfis!prescricoes_criado_por_fkey(nome), aprovador:perfis!prescricoes_aprovado_por_fkey(nome), residente:residentes(nome, quarto, alergias)";

const COR: Record<StatusPrescricao, string> = {
  aguardando: "bg-amber-100 text-amber-900",
  ativa: "bg-emerald-100 text-emerald-800",
  suspensa: "bg-slate-100 text-slate-700",
  recusada: "bg-rose-100 text-rose-800",
};

function data(d: string) {
  return d.split("-").reverse().join("/");
}

/** Um remédio da receita, com as ações que a pessoa pode fazer. */
export default function ItemPrescricao({
  p,
  podeAprovar,
  podeSuspender,
  voltar,
  mostrarResidente = false,
}: {
  p: Prescricao;
  podeAprovar: boolean;
  podeSuspender: boolean;
  voltar: string;
  mostrarResidente?: boolean;
}) {
  return (
    <article className="cartao space-y-2">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          {mostrarResidente && p.residente && <p className="text-sm font-semibold text-slate-600">{p.residente.nome}</p>}
          <p className="text-base font-semibold">
            {p.medicamento}
            {p.apresentacao && <span className="font-normal text-slate-600"> {p.apresentacao}</span>}
          </p>
          <p className="text-sm text-slate-700">
            {p.dose} · {p.via} ·{" "}
            {p.se_necessario ? <>se necessário{p.indicacao && ` (${p.indicacao})`}</> : p.horarios.map((h) => h.slice(0, 5)).join(", ")}
          </p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${COR[p.status]}`}>{NOMES_STATUS_PRESCRICAO[p.status]}</span>
      </div>
      <p className="text-xs text-slate-500">
        De {data(p.inicio)}
        {p.fim ? ` até ${data(p.fim)}` : " (uso contínuo)"}
        {p.controle !== "nenhum" && <span className="font-semibold text-amber-800"> · {NOMES_CONTROLE[p.controle]}</span>}
        {p.criador && ` · cadastrado por ${p.criador.nome} em ${dataHoraLocal(p.criado_em)}`}
        {p.aprovador && p.aprovado_em && ` · aprovado por ${p.aprovador.nome} em ${dataHoraLocal(p.aprovado_em)}`}
      </p>
      {p.instrucoes && <p className="text-sm text-slate-600">{p.instrucoes}</p>}
      {p.motivo_encerramento && (
        <p className="text-sm text-slate-600">
          Motivo: {p.motivo_encerramento}
          {p.encerrado_em && ` (${dataHoraLocal(p.encerrado_em)})`}
        </p>
      )}

      {p.status === "aguardando" && podeAprovar && (
        <div className="flex flex-wrap items-start gap-2">
          <form action={aprovarPrescricao}>
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="voltar" value={voltar} />
            <button className="botao !min-h-11">Aprovar</button>
          </form>
          <details>
            <summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium text-slate-700 underline">Recusar</summary>
            <form action={recusarPrescricao} className="mt-2 flex gap-2">
              <input type="hidden" name="id" value={p.id} />
              <input type="hidden" name="voltar" value={voltar} />
              <input name="motivo" className="campo" placeholder="Motivo (ex.: dose errada)" required />
              <button className="botao-perigo !min-h-11">Recusar</button>
            </form>
          </details>
        </div>
      )}

      {(p.status === "ativa" || p.status === "aguardando") && podeSuspender && (
        <details>
          <summary className="cursor-pointer text-sm text-slate-600 underline">Suspender ou mudar dose</summary>
          <p className="mt-1 text-xs text-slate-500">
            Para mudar a dose ou o horário, cadastre o remédio de novo na nova receita e suspenda este.
          </p>
          <form action={suspenderPrescricao} className="mt-2 flex gap-2">
            <input type="hidden" name="id" value={p.id} />
            <input type="hidden" name="voltar" value={voltar} />
            <input name="motivo" className="campo" placeholder="Motivo (ex.: médico suspendeu)" required />
            <button className="botao-secundario !min-h-11">Suspender</button>
          </form>
        </details>
      )}
    </article>
  );
}
