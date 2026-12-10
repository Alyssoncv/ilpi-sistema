/** Plano de Contingência para Emergências da ILPI: cenários, contatos e lista de evacuação. */

export type Cenario = { id: string; nome: string; acoes: string };

/** Cenários e ações padrão. A enfermeira RT ou o administrador ajustam à realidade da casa. */
export const CENARIOS: Cenario[] = [
  {
    id: "incendio",
    nome: "Incêndio ou fumaça",
    acoes:
      "1. Dar o alarme e ligar 193 (Bombeiros).\n2. Se for pequeno e seguro, usar o extintor certo; se não, não enfrentar o fogo.\n3. Desligar a energia no quadro geral e fechar o gás.\n4. Retirar primeiro quem está perto do fogo, depois acamados e cadeirantes (lista de evacuação).\n5. Fechar portas atrás de si, andar abaixado se houver fumaça, nunca usar elevador.\n6. Reunir todos no ponto de encontro e conferir a lista nome a nome.\n7. Avisar a RT, o administrador e as famílias.",
  },
  {
    id: "energia",
    nome: "Falta de energia elétrica",
    acoes:
      "1. Ligar para a distribuidora e anotar o protocolo.\n2. Pegar as lanternas; não usar velas.\n3. Verificar primeiro quem usa equipamento elétrico (concentrador de oxigênio, aspirador, colchão pneumático) e acionar o plano de cada um.\n4. Manter geladeira de remédios e alimentos fechada; anotar a temperatura ao voltar a energia (insulina e vacinas).\n5. Se passar de 4 horas, avisar a RT para decidir sobre remoção de quem depende de aparelho.",
  },
  {
    id: "agua",
    nome: "Falta de água",
    acoes:
      "1. Ligar para a companhia de saneamento e anotar o protocolo.\n2. Usar a reserva da caixa d'água só para beber, cozinhar, higiene íntima e remédios.\n3. Comprar ou pedir água mineral se passar de 12 horas.\n4. Reforçar a hidratação dos residentes (risco de desidratação).\n5. Usar álcool 70% para as mãos enquanto faltar água.",
  },
  {
    id: "surto",
    nome: "Surto de doença (diarreia, gripe, covid, escabiose)",
    acoes:
      "1. Avisar a RT na hora; ela notifica a vigilância epidemiológica do município.\n2. Isolar os doentes no quarto ou em área separada, com equipe fixa se possível.\n3. Reforçar higiene das mãos, máscaras, luvas e limpeza das superfícies.\n4. Suspender atividades em grupo e visitas, se a RT ou a vigilância orientar.\n5. Registrar cada caso como intercorrência no sistema (entra nos indicadores).",
  },
  {
    id: "equipe",
    nome: "Falta de funcionários",
    acoes:
      "1. O supervisor do turno avisa o administrador assim que souber.\n2. Chamar a lista de sobreaviso ou estender o turno com acordo.\n3. Priorizar medicação, alimentação, hidratação, higiene e mudança de decúbito.\n4. Adiar tarefas que podem esperar (limpeza pesada, atividades).",
  },
  {
    id: "desaparecimento",
    nome: "Residente desaparecido ou fora da casa",
    acoes:
      "1. Procurar em toda a casa e no entorno imediatamente (quartos, banheiros, áreas externas).\n2. Se não achar em 15 minutos, ligar 190 (Polícia) com foto, roupa e descrição.\n3. Avisar a RT, o administrador e a família.\n4. Registrar como intercorrência com horário de cada passo.",
  },
  {
    id: "clima",
    nome: "Calor extremo, temporal ou alagamento",
    acoes:
      "1. Calor: oferecer água de hora em hora, manter os residentes na sombra e ambientes ventilados.\n2. Temporal: fechar janelas, desligar aparelhos da tomada, afastar todos de árvores e portões.\n3. Alagamento: levar residentes para a parte mais alta, desligar a energia da área e ligar 199 (Defesa Civil).",
  },
  {
    id: "evacuacao",
    nome: "Evacuação total da casa",
    acoes:
      "1. Quem coordena decide a evacuação e avisa todos.\n2. Seguir a lista de evacuação: acamados e cadeirantes têm um funcionário cada.\n3. Levar a pasta de emergência: lista de residentes, remédios do dia, receitas e contatos das famílias.\n4. Conferir todos no ponto de encontro e depois no local de abrigo.\n5. Comunicar famílias, vigilância sanitária e Ministério Público se o abrigo for fora da ILPI.",
  },
];

export const CONTATOS_PADRAO = [
  { nome: "SAMU", telefone: "192" },
  { nome: "Bombeiros", telefone: "193" },
  { nome: "Polícia Militar", telefone: "190" },
  { nome: "Defesa Civil", telefone: "199" },
  { nome: "Distribuidora de energia", telefone: "" },
  { nome: "Companhia de água", telefone: "" },
  { nome: "Remoção contratada", telefone: "" },
  { nome: "Hospital de referência", telefone: "" },
  { nome: "Vigilância sanitária municipal", telefone: "" },
];

export const LOCOMOCAO: Record<string, string> = {
  acamado: "Acamado: maca ou lençol, 2 pessoas",
  cadeira: "Cadeira de rodas: 1 pessoa",
  ajuda: "Anda com ajuda: 1 pessoa",
  equipamento: "Bengala ou andador: acompanhar",
  independente: "Anda sozinho: orientar",
  "": "Sem avaliação: confirmar com a enfermagem",
};

export type DadosContingencia = {
  ponto_encontro?: string;
  abrigo?: string;
  coordenador?: string;
  substituto?: string;
  recursos?: string;
  contatos?: { nome: string; telefone: string }[];
  cenarios?: Record<string, { acoes: string; responsavel: string }>;
  outros_cenarios?: string;
};

export function lerContatos(get: (n: string) => string, linhas: number) {
  const out: { nome: string; telefone: string }[] = [];
  for (let i = 0; i < linhas; i++) {
    const c = { nome: get(`contato_${i}_nome`), telefone: get(`contato_${i}_telefone`) };
    if (c.nome) out.push(c);
  }
  return out;
}

/** Revisão anual: em dia, vencendo (30 dias) ou vencida. */
export function situacaoRevisao(proxima: string | null, hoje: string): "sem" | "vencida" | "vencendo" | "em_dia" {
  if (!proxima) return "sem";
  if (proxima < hoje) return "vencida";
  const d = (new Date(`${proxima}T12:00:00Z`).getTime() - new Date(`${hoje}T12:00:00Z`).getTime()) / 86400000;
  return d <= 30 ? "vencendo" : "em_dia";
}

export function maisUmAno(dia: string): string {
  const [a, m, d] = dia.split("-");
  return m === "02" && d === "29" ? `${Number(a) + 1}-02-28` : `${Number(a) + 1}-${m}-${d}`;
}
