import Link from "next/link";
import { acessoMedicacao, podeIndicadores, podeVerDocumentos } from "@/lib/sessao-regras";
import { supabaseServidor } from "@/lib/supabase/server";
import { limitesDoDia, diaLocal, situacao } from "@/lib/tarefas";
import type { Perfil } from "@/lib/tipos";
import BotaoSair from "./BotaoSair";
import BotaoTema from "./BotaoTema";
import { Logo } from "./Logo";
import MarcaMenu from "./MarcaMenu";
import MenuLateral, { type GrupoMenu } from "./MenuLateral";

interface Contadores {
  atrasadas: number;
  visitasHoje: number;
  receitasAguardando: number;
  pedirRemedio: number;
}

function grupos(perfil: Perfil, c: Contadores): GrupoMenu[] {
  const admin = perfil.papel === "admin";
  const lista: GrupoMenu[] = [
    { itens: [{ href: "/painel", nome: "Painel", icone: "painel", contador: c.atrasadas, tom: "vermelho", dica: "Tarefas atrasadas hoje" }] },
    {
      titulo: "Dia a dia",
      itens: [
        { href: "/tarefas", nome: "Minhas tarefas", icone: "tarefas" },
        { href: "/cuidados", nome: "Registros do dia", icone: "cuidados", tambem: ["/cuidados/atividades", "/cuidados/planilhas"] },
        { href: "/passagem", nome: "Passagem de plantão", icone: "passagem" },
        { href: "/agenda", nome: "Agenda", icone: "agenda" },
        { href: "/visitas", nome: "Visitas", icone: "visitas", contador: c.visitasHoje, tom: "amarelo", dica: "Visitas marcadas para hoje" },
      ],
    },
    {
      titulo: "Saúde",
      itens: [
        { href: "/prontuario", nome: "Prontuário", icone: "prontuario" },
        { href: "/medicacao", nome: "Medicação", icone: "medicacao" },
        { href: "/receitas", nome: "Receitas", icone: "receitas", contador: c.receitasAguardando, tom: "amarelo", dica: "Receitas aguardando aprovação" },
        { href: "/estoque", nome: "Estoque", icone: "estoque", contador: c.pedirRemedio, tom: "vermelho", dica: "Remédios para pedir" },
        { href: "/consultas", nome: "Consultas e exames", icone: "consultas" },
        { href: "/vacinas", nome: "Vacinação", icone: "vacinas" },
        ...(podeIndicadores(perfil) ? [{ href: "/indicadores", nome: "Indicadores RDC 502", icone: "indicadores" as const }] : []),
        { href: "/pais", nome: "PAIS", icone: "pais", tambem: ["/pais/editar"] },
        { href: "/contingencia", nome: "Plano de contingência", icone: "contingencia", tambem: ["/contingencia/editar"] },
        ...(podeVerDocumentos(perfil) ? [{ href: "/documentos", nome: "Documentos da ILPI", icone: "documentos" as const }] : []),
        { href: "/nutricao", nome: "Nutrição", icone: "nutricao" },
      ],
    },
    {
      titulo: "Cozinha e rotina",
      itens: [
        { href: "/cardapio", nome: "Cardápio", icone: "cardapio" },
        { href: "/admin/modelos", nome: "Tarefas da rotina", icone: "rotina" },
      ],
    },
    {
      titulo: "Cadastros",
      itens: [
        { href: "/admin/residentes", nome: "Residentes", icone: "residentes" },
        ...(admin ? [{ href: "/admin/equipe", nome: "Equipe", icone: "equipe" as const }] : []),
      ],
    },
  ];
  if (admin) {
    lista.push({
      separado: true,
      itens: [{ href: "/admin/configuracoes", nome: "Configurações", icone: "configuracoes", tambem: ["/admin/areas"] }],
    });
  }
  return lista;
}

/** Números das bolinhas do menu. Se o banco falhar, o menu aparece sem números. */
async function contar(): Promise<Contadores> {
  const zero = { atrasadas: 0, visitasHoje: 0, receitasAguardando: 0, pedirRemedio: 0 };
  try {
    const sb = await supabaseServidor();
    const { inicio, fim } = limitesDoDia(diaLocal(new Date()));
    const [{ data: tarefas }, { count: visitas }, { count: receitas }, { data: estoque }] = await Promise.all([
      sb.from("tarefas").select("prazo, tolerancia_min, status").eq("status", "pendente").gte("prazo", inicio).lt("prazo", fim),
      sb.from("visitas").select("id", { count: "exact", head: true }).eq("status", "agendada").gte("inicio", inicio).lt("inicio", fim),
      sb.from("prescricoes").select("id", { count: "exact", head: true }).eq("status", "aguardando"),
      sb.rpc("estoque_resumo"),
    ]);
    const agora = new Date();
    return {
      atrasadas: (tarefas ?? []).filter((t) => situacao(t, agora) === "atrasada").length,
      visitasHoje: visitas ?? 0,
      receitasAguardando: receitas ?? 0,
      pedirRemedio: ((estoque ?? []) as { pedir: boolean }[]).filter((e) => e.pedir).length,
    };
  } catch {
    return zero;
  }
}

async function nomeInstituicao(): Promise<string> {
  try {
    const sb = await supabaseServidor();
    const { data } = await sb.from("config_instituicao").select("nome").maybeSingle();
    return data?.nome || "ILPI";
  } catch {
    return "ILPI";
  }
}

/**
 * Estrutura das telas, no visual do gestao-gd. Gestores têm menu lateral azul-marinho agrupado
 * (fixo no computador, gaveta no celular). Colaboradores têm uma barra no topo com abas.
 */
export default async function Moldura({ perfil, atual, children }: { perfil: Perfil; atual: string; children: React.ReactNode }) {
  if (perfil.papel === "colaborador") {
    const instituicao = await nomeInstituicao();
    const med = acessoMedicacao(perfil);
    const abas = [
      { href: "/tarefas", nome: "Tarefas" },
      { href: "/cuidados", nome: "Cuidados" },
      ...(med.ver ? [{ href: "/medicacao", nome: "Medicação" }] : []),
      ...(med.aprovar ? [{ href: "/receitas", nome: "Receitas" }, { href: "/estoque", nome: "Estoque" }, { href: "/vacinas", nome: "Vacinas" }, { href: "/indicadores", nome: "Indicadores" }, { href: "/pais", nome: "PAIS" }] : []),
      { href: "/prontuario", nome: "Saúde" },
      { href: "/passagem", nome: "Plantão" },
      { href: "/contingencia", nome: "Emergência" },
      ...(podeVerDocumentos(perfil) ? [{ href: "/documentos", nome: "Documentos" }] : []),
      { href: "/cardapio", nome: "Cardápio" },
      ...(perfil.nutricionista ? [{ href: "/nutricao", nome: "Nutrição" }] : []),
    ];
    return (
      <>
        <MarcaMenu tipo="abas" />
        <header className="sticky top-0 z-10 bg-[var(--menu)] text-[#fff] shadow-sm print:hidden">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2">
            <span className="flex min-w-0 items-center gap-2 font-[family-name:var(--fonte-titulo)] font-bold">
              <Logo />
              <span className="truncate">{instituicao}</span>
            </span>
            <details className="relative">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-lg px-2 text-sm text-[var(--menu-texto)] [&::-webkit-details-marker]:hidden">
                <span className="max-w-40 truncate">{perfil.nome}</span>
                <span aria-hidden="true">▾</span>
              </summary>
              <div className="absolute right-0 mt-1 w-56 space-y-3 rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-lg">
                <div>
                  <p className="mb-1 text-xs font-medium text-slate-500">Aparência</p>
                  <BotaoTema />
                </div>
                <div className="border-t border-slate-100 pt-2 text-sm">
                  <BotaoSair />
                </div>
              </div>
            </details>
          </div>
          {abas.length > 1 && (
            <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2">
              {abas.map((a) => (
                <Link
                  key={a.href}
                  href={a.href}
                  prefetch={false}
                  className={`flex min-h-10 flex-1 shrink-0 items-center justify-center whitespace-nowrap rounded-lg px-3 text-sm font-semibold transition-transform active:scale-[0.97] ${
                    atual === a.href ? "bg-[#ffc20e] text-[#021b37]" : "bg-white/5 text-[var(--menu-texto)] hover:bg-white/10 hover:text-[#fff]"
                  }`}
                >
                  {a.nome}
                </Link>
              ))}
            </nav>
          )}
        </header>
        {children}
      </>
    );
  }

  const [contadores, instituicao] = await Promise.all([contar(), nomeInstituicao()]);
  return (
    <div className="md:pl-60">
      <MarcaMenu tipo="lateral" />
      <MenuLateral
        grupos={grupos(perfil, contadores)}
        atual={atual}
        instituicao={instituicao}
        usuario={perfil.nome}
        papel={perfil.papel === "admin" ? "Administrador" : "Supervisor"}
        acoes={
          <>
            <BotaoTema icone />
            <BotaoSair icone />
          </>
        }
      />
      {children}
    </div>
  );
}
