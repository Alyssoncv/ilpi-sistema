import Link from "next/link";
import Moldura from "@/components/Moldura";
import { exigirPerfil } from "@/lib/sessao";
import { podeEditarFicha, podeIndicadores, podeVerDocumentos, veProntuario } from "@/lib/sessao-regras";

type Item = { href: string; nome: string; desc: string; ve: boolean };

/** Todos os relatórios, planilhas e documentos num lugar só (cada um aparece só para quem pode ver). */
export default async function Relatorios() {
  const perfil = await exigirPerfil();
  const ficha = podeEditarFicha(perfil);
  const grupos: { titulo: string; itens: Item[] }[] = [
    {
      titulo: "Vigilância sanitária (RDC 502)",
      itens: [
        { href: "/indicadores", nome: "Indicadores mensais e consolidado do ano", desc: "Fechamento do mês, eventos sentinela e consolidado de janeiro.", ve: podeIndicadores(perfil) },
        { href: "/pais", nome: "PAIS", desc: "Plano de Atenção Integral à Saúde, com avaliação anual.", ve: ficha },
        { href: "/contingencia", nome: "Plano de contingência", desc: "O que fazer em cada emergência e lista de evacuação.", ve: true },
        { href: "/documentos", nome: "Documentos da ILPI", desc: "Alvarás, licenças, contratos e laudos com validade.", ve: podeVerDocumentos(perfil) },
      ],
    },
    {
      titulo: "Planilhas de cuidado",
      itens: [
        { href: "/cuidados/planilhas", nome: "Planilhas do dia", desc: "Alimentação, hidratação, banho e higiene, decúbito e atividades.", ve: ficha },
        { href: "/vacinas", nome: "Cobertura vacinal", desc: "Planilha de vacinação de todos os residentes.", ve: veProntuario(perfil) || ficha },
      ],
    },
    {
      titulo: "Por residente",
      itens: [
        { href: "/prontuario", nome: "PIA, ficha de admissão e escalas", desc: "Abra o residente no prontuário: PIA em PDF, ficha, dependência, Morse e Braden.", ve: veProntuario(perfil) || ficha },
        { href: "/nutricao", nome: "Nutrição", desc: "MAN, receituário e pedidos da nutricionista.", ve: veProntuario(perfil) },
      ],
    },
  ];

  return (
    <Moldura perfil={perfil} atual="/relatorios">
      <main className="mx-auto max-w-4xl space-y-5 p-4 pb-16">
        <div>
          <h1 className="text-2xl font-bold">Relatórios</h1>
          <p className="text-slate-600">Todos os relatórios, planilhas e documentos para imprimir ou salvar em PDF.</p>
        </div>
        {grupos.map((g) => {
          const itens = g.itens.filter((i) => i.ve);
          if (!itens.length) return null;
          return (
            <section key={g.titulo} className="space-y-2">
              <h2 className="text-lg font-bold">{g.titulo}</h2>
              <div className="grid gap-2 sm:grid-cols-2">
                {itens.map((i) => (
                  <Link key={i.href} href={i.href} className="cartao hover:border-teal-600">
                    <span className="block font-bold">{i.nome}</span>
                    <span className="text-sm text-slate-600">{i.desc}</span>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
      </main>
    </Moldura>
  );
}
