export type Tema = "claro" | "escuro" | "auto";

/** Padrão do sistema (igual ao gestao-gd): escuro. */
export const TEMA_PADRAO: Tema = "escuro";

/** Script que roda antes de a página aparecer, para não piscar o tema errado. */
export const SCRIPT_TEMA = `(function(){try{var t=localStorage.getItem('tema')||'escuro';var e=t==='escuro'||(t==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('escuro',e)}catch(_){}})()`;

export function aplicarTema(tema: Tema) {
  const escuro = tema === "escuro" || (tema === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.classList.toggle("escuro", escuro);
}
