import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { ReactNode } from "react";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import {
  ADMINISTRA, ANAMNESE, AUXILIO, ESTADO_CIVIL, PAGA_POR, progressoFicha, RENDA,
  type Anamnese, type AtividadeProposta, type Pergunta,
} from "@/lib/admissao";
import { GRAU_ROMANO, type Grau } from "@/lib/dependencia";
import { salvarFicha } from "../../acoes-ficha";

type Ficha = Record<string, unknown> & { anamnese?: Anamnese; atividades_propostas?: AtividadeProposta[] };

const pilula =
  "flex min-h-11 items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-sm has-[:checked]:border-teal-600 has-[:checked]:bg-teal-50";

function Secao({ titulo, children, aberta }: { titulo: string; children: ReactNode; aberta?: boolean }) {
  return (
    <details className="cartao group" open={aberta}>
      <summary className="flex cursor-pointer list-none items-center justify-between text-lg font-bold">
        {titulo}
        <span className="text-sm font-normal text-slate-500 group-open:hidden">abrir</span>
      </summary>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">{children}</div>
    </details>
  );
}

function Texto({ nome, rotulo, f, largo, area, tipo }: { nome: string; rotulo: string; f: Ficha; largo?: boolean; area?: boolean; tipo?: string }) {
  const v = (f[nome] as string | number | null | undefined) ?? "";
  return (
    <label className={largo || area ? "sm:col-span-2" : ""}>
      <span className="rotulo">{rotulo}</span>
      {area ? (
        <textarea name={nome} className="campo min-h-20" defaultValue={String(v)} />
      ) : (
        <input name={nome} type={tipo ?? "text"} className="campo" defaultValue={String(v)} />
      )}
    </label>
  );
}

function Opcoes({ nome, rotulo, opcoes, valor, multipla }: { nome: string; rotulo: string; opcoes: [string, string][]; valor: unknown; multipla?: boolean }) {
  const marcados = new Set(Array.isArray(valor) ? (valor as string[]) : valor ? [String(valor)] : []);
  return (
    <fieldset className="sm:col-span-2">
      <legend className="rotulo">{rotulo}</legend>
      <div className="flex flex-wrap gap-2 pt-1">
        {opcoes.map(([v, txt]) => (
          <label key={v} className={pilula}>
            <input type={multipla ? "checkbox" : "radio"} name={nome} value={v} defaultChecked={marcados.has(v)} className="h-4 w-4" />
            {txt}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function PerguntaAnamnese({ p, a }: { p: Pergunta; a: Anamnese }) {
  const r = a[p.id];
  if (p.tipo === "texto")
    return (
      <label className="sm:col-span-2">
        <span className="rotulo">{p.texto}</span>
        <input name={`a_${p.id}`} className="campo" defaultValue={r?.r ?? ""} />
      </label>
    );
  if (p.tipo === "escolha" || p.tipo === "multipla")
    return <Opcoes nome={`a_${p.id}`} rotulo={p.texto} opcoes={p.opcoes} valor={p.tipo === "multipla" ? r?.m : r?.r} multipla={p.tipo === "multipla"} />;
  return (
    <fieldset className="space-y-1.5 border-t border-slate-100 pt-2 sm:col-span-2">
      <legend className="font-medium">{p.texto}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <label className={pilula}>
          <input type="radio" name={`a_${p.id}`} value="sim" defaultChecked={r?.r === "sim"} className="h-4 w-4" />
          Sim
        </label>
        <label className={pilula}>
          <input type="radio" name={`a_${p.id}`} value="nao" defaultChecked={r?.r === "nao"} className="h-4 w-4" />
          Não
        </label>
        {p.detalhe && <input name={`d_${p.id}`} className="campo min-w-0 flex-1" placeholder={p.detalhe} aria-label={p.detalhe} defaultValue={r?.d ?? ""} />}
      </div>
    </fieldset>
  );
}

export default async function FichaAdmissao({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ aviso?: string; erro?: string }>;
}) {
  const perfil = await exigirPerfil();
  const { id } = await params;
  if (!podeEditarFicha(perfil)) redirect(`/prontuario/${id}`);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [{ data: residente }, { data: fichaBruta }, { data: familiares }, { data: aval }] = await Promise.all([
    sb.from("residentes").select("*").eq("id", id).maybeSingle(),
    sb.from("residentes_ficha").select("*, autor:perfis!residentes_ficha_atualizado_por_fkey(nome)").eq("residente_id", id).maybeSingle(),
    sb.from("residentes_familiares").select("*").eq("residente_id", id).order("ordem"),
    sb.from("avaliacoes_dependencia").select("grau, avaliado_em").eq("residente_id", id).order("avaliado_em", { ascending: false }).order("criado_em", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!residente) notFound();
  const f: Ficha = (fichaBruta as Ficha | null) ?? {};
  const anamnese: Anamnese = f.anamnese ?? {};
  const fams = familiares ?? [];
  const linhasFam = Array.from({ length: Math.max(3, fams.length + 1) }, (_, i) => fams[i]);
  const atividades = f.atividades_propostas ?? [];
  const linhasAtiv = Array.from({ length: Math.max(4, atividades.length + 1) }, (_, i) => atividades[i]);
  const prog = progressoFicha(fichaBruta as Record<string, unknown> | null, fams.length);
  const autor = (fichaBruta as { autor?: { nome: string } | null } | null)?.autor;
  const dataBr = (d: string) => d.split("-").reverse().join("/");

  return (
    <Moldura perfil={perfil} atual="/prontuario">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16">
        <Link href={`/prontuario/${id}`} className="text-sm font-semibold text-teal-800">
          ← {residente.nome}
        </Link>
        <header className="space-y-1">
          <h1 className="text-2xl font-bold">Ficha de admissão</h1>
          <p className="text-slate-600">
            {residente.nome} · {prog.feitos} de {prog.total} partes preenchidas
            {f.atualizado_em ? ` · atualizada em ${new Date(String(f.atualizado_em)).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}${autor ? ` por ${autor.nome}` : ""}` : ""}
          </p>
          <p className="text-sm text-slate-500">
            Só gestores e a enfermeira veem esta ficha. Ela alimenta o PIA. Pode salvar pela metade e completar depois.
          </p>
        </header>
        <Avisos aviso={sp.aviso} erro={sp.erro} />

        <form action={salvarFicha} className="space-y-4">
          <input type="hidden" name="residente_id" value={id} />

          <section className="cartao grid gap-2 text-sm sm:grid-cols-2">
            <p className="font-semibold sm:col-span-2">Dados do cadastro</p>
            <p>
              <span className="text-slate-500">Nascimento:</span> {residente.data_nascimento ? dataBr(residente.data_nascimento) : "não informado"}
            </p>
            <p>
              <span className="text-slate-500">Quarto:</span> {residente.quarto || "não informado"}
            </p>
            <p>
              <span className="text-slate-500">Diagnósticos:</span> {residente.diagnosticos || "não informado"}
            </p>
            <p>
              <span className="text-slate-500">Alergias:</span> {residente.alergias || "nenhuma"}
            </p>
            <p>
              <span className="text-slate-500">Plano de saúde:</span> {residente.plano_saude || "não informado"}
              {residente.cartao_sus && ` · SUS ${residente.cartao_sus}`}
            </p>
            <p>
              <span className="text-slate-500">Grau de dependência:</span>{" "}
              {aval ? `${GRAU_ROMANO[aval.grau as Grau]} (avaliado em ${dataBr(aval.avaliado_em)})` : residente.grau_dependencia ? GRAU_ROMANO[residente.grau_dependencia as Grau] : "não avaliado"}{" "}
              <Link href={`/prontuario/${id}/dependencia`} className="text-teal-800 underline">
                avaliar
              </Link>
            </p>
            {perfil.papel === "admin" && (
              <Link href={`/admin/residentes/${id}`} className="text-teal-800 underline sm:col-span-2">
                Editar dados do cadastro
              </Link>
            )}
          </section>

          <Secao titulo="Dados gerais" aberta>
            <Texto nome="data_entrada" rotulo="Data de entrada na ILPI" f={f} tipo="date" />
            <Texto nome="documento" rotulo="Documento (RG ou CPF)" f={f} />
            <Opcoes nome="sexo" rotulo="Sexo" opcoes={[["F", "Feminino"], ["M", "Masculino"]]} valor={f.sexo} />
            <Opcoes nome="estado_civil" rotulo="Estado civil" opcoes={ESTADO_CIVIL} valor={f.estado_civil} />
            <Texto nome="conjuge_nome" rotulo="Nome do cônjuge" f={f} />
            <Texto nome="conjuge_situacao" rotulo="Situação atual do cônjuge" f={f} />
            <Texto nome="num_filhos" rotulo="Número de filhos" f={f} tipo="number" />
            <Texto nome="endereco_anterior" rotulo="Endereço anterior" f={f} />
            <Texto nome="motivo_moradia" rotulo="Motivo da opção pela moradia na ILPI" f={f} area />
          </Secao>

          <Secao titulo="Vínculos familiares">
            <div className="space-y-3 sm:col-span-2">
              {linhasFam.map((x, i) => (
                <fieldset key={i} className="grid gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-3">
                  <legend className="px-1 text-sm font-semibold">Familiar {i + 1}</legend>
                  <input name="fam_nome" className="campo" placeholder="Nome" aria-label={`Nome do familiar ${i + 1}`} defaultValue={x?.nome ?? ""} />
                  <input name="fam_parentesco" className="campo" placeholder="Parentesco" aria-label="Parentesco" defaultValue={x?.parentesco ?? ""} />
                  <input name="fam_telefone" type="tel" className="campo" placeholder="Telefone" aria-label="Telefone" defaultValue={x?.telefone ?? ""} />
                  <input name="fam_endereco" className="campo sm:col-span-3" placeholder="Endereço" aria-label="Endereço" defaultValue={x?.endereco ?? ""} />
                  <select name="fam_impedido" className="campo" aria-label="Pode visitar?" defaultValue={x?.impedido_visita ? "sim" : "nao"}>
                    <option value="nao">Pode visitar</option>
                    <option value="sim">Impedido de visitar</option>
                  </select>
                  <input name="fam_motivo" className="campo sm:col-span-2" placeholder="Motivo do impedimento (se houver)" aria-label="Motivo do impedimento" defaultValue={x?.motivo_impedimento ?? ""} />
                </fieldset>
              ))}
              <p className="text-xs text-slate-500">Para mais familiares, salve: aparece uma linha nova. Para tirar um, apague o nome.</p>
            </div>
            <Texto nome="relacao_familia_com_idoso" rotulo="Como é a relação dos familiares com a pessoa idosa" f={f} area />
            <Texto nome="relacao_idoso_com_familia" rotulo="Como é a relação da pessoa idosa com os familiares" f={f} area />
            <Texto nome="visao_equipe" rotulo="Visão da equipe sobre o relacionamento familiar" f={f} area />
            <Texto nome="intervencoes_vinculos" rotulo="Intervenções para manter, fortalecer ou resgatar os vínculos" f={f} area />
          </Secao>

          <Secao titulo="Representação legal e renda">
            <Texto nome="representante_legal" rotulo="Representante legal (vazio = o próprio idoso)" f={f} largo />
            <Opcoes nome="curatelado" rotulo="Idoso curatelado?" opcoes={[["sim", "Sim"], ["nao", "Não"]]} valor={f.curatelado === true ? "sim" : fichaBruta ? "nao" : null} />
            <Texto nome="curador_nome" rotulo="Nome do curador" f={f} largo />
            <Opcoes nome="renda" rotulo="Renda e benefícios" opcoes={RENDA} valor={f.renda} multipla />
            <Texto nome="renda_trabalho" rotulo="Atividade remunerada (qual)" f={f} largo />
            <Opcoes nome="administra_recursos" rotulo="Administra os próprios recursos?" opcoes={ADMINISTRA} valor={f.administra_recursos} />
            <Texto nome="quem_administra" rotulo="Se não, quem administra" f={f} />
            <Texto nome="procuracao_nome" rotulo="Tem procuração? Nome do procurador" f={f} />
            <Opcoes nome="manutencao_paga_por" rotulo="A manutenção na ILPI é paga" opcoes={PAGA_POR} valor={f.manutencao_paga_por} multipla />
            <label>
              <span className="rotulo">Valor mensal (R$)</span>
              <input name="valor_manutencao" inputMode="decimal" className="campo" defaultValue={f.valor_manutencao != null ? String(f.valor_manutencao).replace(".", ",") : ""} />
            </label>
          </Secao>

          <Secao titulo="Sobre o idoso">
            <Texto nome="habitos" rotulo="Hábitos e vícios" f={f} />
            <Texto nome="preferencias" rotulo="Preferências culturais e de lazer" f={f} />
            <Texto nome="escolaridade" rotulo="Escolaridade" f={f} />
            <Texto nome="profissao" rotulo="Profissão" f={f} />
            <Texto nome="religiao" rotulo="Religião" f={f} />
            <Texto nome="medico_responsavel" rotulo="Médico responsável" f={f} />
            <Texto nome="unidade_saude" rotulo="Unidade de saúde de referência (UBS)" f={f} />
            <Texto nome="hospital_referencia" rotulo="Hospital de referência" f={f} />
            <Texto nome="outros_servicos" rotulo="Outros serviços de saúde (CAPS, fisioterapia, especialistas)" f={f} />
            <Opcoes nome="cuidados_paliativos" rotulo="Em cuidados paliativos?" opcoes={[["sim", "Sim"], ["nao", "Não"]]} valor={f.cuidados_paliativos === true ? "sim" : fichaBruta ? "nao" : null} />
            <Opcoes nome="possui_laudo" rotulo="Possui laudo médico?" opcoes={[["sim", "Sim"], ["nao", "Não"]]} valor={f.possui_laudo === true ? "sim" : f.possui_laudo === false ? "nao" : null} />
            <Opcoes nome="autonomia_cognitiva" rotulo="Condição de autonomia" opcoes={[["sem_comprometimento", "Sem comprometimento cognitivo"], ["com_comprometimento", "Com comprometimento cognitivo"]]} valor={f.autonomia_cognitiva} />
            <Opcoes nome="necessita_auxilio" rotulo="Se grau II ou III, precisa de auxílio em" opcoes={AUXILIO} valor={f.necessita_auxilio} multipla />
            <Texto nome="necessita_auxilio_outras" rotulo="Outras (quais)" f={f} largo />
            <Texto nome="historico" rotulo="Breve histórico e hábitos pregressos (cirurgias, quedas, fraturas, AVC...)" f={f} area />
            <Texto nome="historico_atual" rotulo="Como o idoso está neste momento" f={f} area />
          </Secao>

          {ANAMNESE.map((s) => (
            <Secao key={s.titulo} titulo={`Anamnese: ${s.titulo.toLowerCase()}`}>
              {s.perguntas.map((p) => (
                <PerguntaAnamnese key={p.id} p={p} a={anamnese} />
              ))}
            </Secao>
          ))}

          <Secao titulo="Atividades propostas (PIA)">
            <div className="space-y-2 sm:col-span-2">
              {linhasAtiv.map((x, i) => (
                <div key={i} className="grid gap-2 sm:grid-cols-3">
                  <input name="ativ_nome" className="campo" placeholder="Atividade" aria-label={`Atividade ${i + 1}`} defaultValue={x?.atividade ?? ""} />
                  <input name="ativ_freq" className="campo" placeholder="Frequência" aria-label="Frequência" defaultValue={x?.frequencia ?? ""} />
                  <input name="ativ_obj" className="campo" placeholder="Objetivo" aria-label="Objetivo" defaultValue={x?.objetivo ?? ""} />
                </div>
              ))}
            </div>
          </Secao>

          <div className="sticky bottom-3 z-10">
            <button className="botao w-full shadow-lg">Salvar ficha</button>
          </div>
        </form>
      </main>
    </Moldura>
  );
}
