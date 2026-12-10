import { Bell, Building2, ChefHat, Layers, Stethoscope, Users } from "lucide-react";
import Avisos from "@/components/Avisos";
import Moldura from "@/components/Moldura";
import CartaoConfig from "@/components/config/CartaoConfig";
import { lerConfig } from "@/app/agenda/dados";
import { exigirPerfil } from "@/lib/sessao";
import { supabaseServidor } from "@/lib/supabase/server";
import { DIAS_SEMANA } from "@/lib/tarefas";
import { REFEICOES } from "@/lib/cardapio";

const h = (t?: string | null) => String(t ?? "").slice(0, 5);

/** Dias marcados em texto curto: "Seg a Sex", "Todos os dias", "Seg, Qua, Sex". */
function textoDias(dias: number[]): string {
  const d = [...dias].sort();
  if (d.length === 7) return "Todos os dias";
  if (!d.length) return "Nenhum dia marcado";
  const seguidos = d.every((x, i) => i === 0 || x === d[i - 1] + 1);
  return seguidos && d.length > 2 ? `${DIAS_SEMANA[d[0]]} a ${DIAS_SEMANA[d[d.length - 1]]}` : d.map((x) => DIAS_SEMANA[x]).join(", ");
}

export default async function Configuracoes({ searchParams }: { searchParams: Promise<{ aviso?: string; erro?: string }> }) {
  const perfil = await exigirPerfil(["admin"]);
  const sp = await searchParams;
  const sb = await supabaseServidor();
  const [cfg, { data: areas }, { data: cozinha }, { data: inst }, { count: aparelhos }] = await Promise.all([
    lerConfig(),
    sb.from("areas").select("id, nome, ativa").order("nome"),
    sb.from("config_cozinha").select("*").maybeSingle(),
    sb.from("config_instituicao").select("*").maybeSingle(),
    sb.from("push_inscricoes").select("id", { count: "exact", head: true }).eq("perfil_id", perfil.id),
  ]);
  const ativas = (areas ?? []).filter((a) => a.ativa);
  const nomeArea = (id?: string | null) => ativas.find((a) => a.id === id)?.nome;

  const instOk = !!inst && inst.nome !== "ILPI" && !!inst.endereco;
  const cozinhaOk = !!cozinha?.area_cozinha_id;
  const visitasOk = cfg.visita_dias.length > 0;

  const grupos = [
    {
      titulo: "Instituição",
      cartoes: [
        {
          nome: "Instituição",
          Icone: Building2,
          cor: "#6cb2ff",
          ok: instOk,
          situacao: instOk ? "Preenchido" : "Falta preencher",
          linhas: [inst?.nome ?? "ILPI", "Sai no cabeçalho dos documentos", inst?.telefone || inst?.cnpj ? [inst?.telefone, inst?.cnpj].filter(Boolean).join(" · ") : "Endereço, telefone e CNPJ"],
          href: "/admin/configuracoes/instituicao",
          botao: instOk ? "Editar" : "Preencher",
        },
        {
          nome: "Áreas",
          Icone: Layers,
          cor: "#3fd39a",
          ok: ativas.length > 0,
          situacao: ativas.length ? `${ativas.length} ${ativas.length === 1 ? "área ativa" : "áreas ativas"}` : "Nenhuma área",
          linhas: ativas.length ? [ativas.map((a) => a.nome).join(", "), "Cada colaborador vê só as tarefas da sua área"] : ["Crie as áreas da equipe"],
          href: "/admin/areas",
          botao: "Abrir",
        },
      ],
    },
    {
      titulo: "Rotinas",
      cartoes: [
        {
          nome: "Visitas",
          Icone: Users,
          cor: "#3fd39a",
          ok: visitasOk,
          situacao: visitasOk ? "Ativo" : "Nenhum dia com visita",
          linhas: [
            `${textoDias(cfg.visita_dias)} · ${h(cfg.visita_inicio)} às ${h(cfg.visita_fim)}`,
            `Visita de ${cfg.visita_duracao_min} min · até ${cfg.visita_max_simultaneas} ao mesmo tempo`,
            `Preparo: ${nomeArea(cfg.area_preparo_visita_id) ?? "não cria tarefa"}`,
          ],
          href: "/admin/configuracoes/agenda",
          botao: "Configurar",
        },
        {
          nome: "Consultas e exames",
          Icone: Stethoscope,
          cor: "#c084fc",
          ok: true,
          situacao: "Ativo",
          linhas: [
            `Tarefas vão para: ${nomeArea(cfg.area_consultas_id) ?? "ninguém (não cria tarefa)"}`,
            "Acompanhante escolhido recebe direto",
          ],
          href: "/admin/configuracoes/agenda#consultas",
          botao: "Configurar",
        },
        ...(cozinha
          ? [
              {
                nome: "Cozinha e cardápio",
                Icone: ChefHat,
                cor: "#ffc20e",
                ok: cozinhaOk,
                situacao: cozinhaOk ? (cozinha.area_ajuda_id ? "Ativo" : "Ativo · sem área de ajuda") : "Falta a área da cozinha",
                linhas: [
                  `Cozinha: ${nomeArea(cozinha.area_cozinha_id) ?? "não escolhida"}`,
                  REFEICOES.filter((r) => ["cafe", "almoco", "jantar"].includes(r.id))
                    .map((r) => `${r.nome.split(" ")[0]} ${h(String(cozinha[`h_${r.id}`] ?? r.padrao))}`)
                    .join(" · "),
                  `Véspera às ${h(String(cozinha.h_vespera ?? "14:00"))}`,
                ],
                href: "/admin/configuracoes/cozinha",
                botao: "Configurar",
              },
            ]
          : []),
      ],
    },
    {
      titulo: "Avisos",
      cartoes: [
        {
          nome: "Alertas no celular",
          Icone: Bell,
          cor: "#ff7a7a",
          ok: (aparelhos ?? 0) > 0,
          situacao: aparelhos ? `Ligado em ${aparelhos} ${aparelhos === 1 ? "aparelho" : "aparelhos"}` : "Ainda não ligado para você",
          linhas: ["Avisos de tarefas, visitas e consultas", "Cada pessoa liga no próprio aparelho"],
          href: "/admin/configuracoes/alertas",
          botao: aparelhos ? "Ver" : "Ligar",
        },
      ],
    },
  ];
  const todos = grupos.flatMap((g) => g.cartoes);
  const atencao = todos.filter((c) => !c.ok).length;

  return (
    <Moldura perfil={perfil} atual="/admin/configuracoes">
      <main className="mx-auto max-w-6xl space-y-2 p-4 pb-16 md:p-6">
        <div className="flex flex-wrap items-end gap-3">
          <div className="mr-auto">
            <h1 className="text-2xl">Configurações</h1>
            <p className="text-slate-500">Cada cartão abre só a parte que você quer mudar.</p>
          </div>
          <div className="flex gap-2">
            <span className="selo bg-emerald-100 text-emerald-800">{todos.length - atencao} OK</span>
            {atencao > 0 && <span className="selo bg-amber-100 text-amber-800">{atencao} {atencao === 1 ? "pede" : "pedem"} atenção</span>}
          </div>
        </div>
        <Avisos {...sp} />
        {grupos.map((g) => (
          <section key={g.titulo}>
            <h2 className="mb-2 mt-5 font-[family-name:var(--font-inter)] text-sm font-normal tracking-normal text-slate-500">{g.titulo}</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {g.cartoes.map((c) => (
                <CartaoConfig key={c.nome} {...c} />
              ))}
            </div>
          </section>
        ))}
      </main>
    </Moldura>
  );
}
