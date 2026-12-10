"use client";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";

/**
 * Retorno visual em todo clique, sem precisar mexer em cada tela:
 * - barra amarela no topo assim que se clica num link ou envia um formulário, até a próxima tela abrir;
 * - o botão que enviou o formulário fica travado, com rodinha e "Salvando…" (não dá para clicar duas vezes).
 * Um botão pode trocar o texto com data-texto-enviando="Excluindo…".
 * Formulários com tratamento próprio (onSubmit com estado de envio) usam data-sem-retorno.
 */
function RetornoInterno() {
  const caminho = usePathname();
  const busca = useSearchParams();
  const barra = useRef<HTMLDivElement>(null);
  const limite = useRef<number | undefined>(undefined);

  function terminar() {
    window.clearTimeout(limite.current);
    const b = barra.current;
    if (b && b.dataset.ativa === "1") {
      b.dataset.ativa = "fim";
      window.setTimeout(() => {
        if (b.dataset.ativa === "fim") b.dataset.ativa = "";
      }, 600);
    }
    document.querySelectorAll<HTMLElement>("[data-enviando]").forEach((el) => {
      el.removeAttribute("data-enviando");
      el.removeAttribute("aria-busy");
    });
  }

  function comecar() {
    const b = barra.current;
    if (!b) return;
    b.dataset.ativa = "";
    void b.offsetWidth; // reinicia a animação
    b.dataset.ativa = "1";
    window.clearTimeout(limite.current);
    // Garantia: se nada mudar (ex.: download, erro de rede), some sozinha.
    limite.current = window.setTimeout(terminar, 20_000);
  }

  // Tela nova (ou mesma tela com outros filtros/avisos): terminou de carregar.
  useEffect(terminar, [caminho, busca]);

  useEffect(() => {
    function aoClicar(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const alvo = e.target as HTMLElement;
      // Segundo clique num botão que já está enviando: ignora.
      if (alvo.closest("[data-enviando]")) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      const a = alvo.closest("a");
      if (!a || !a.href || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin) return;
      if (url.pathname === location.pathname && url.search === location.search) return; // mesma tela ou âncora
      comecar();
    }

    function aoEnviar(e: SubmitEvent) {
      const form = e.target as HTMLFormElement;
      if (form.hasAttribute("data-sem-retorno")) return;
      comecar();
      const botao =
        (e.submitter as HTMLElement | null) ?? form.querySelector<HTMLElement>("button:not([type=button]), input[type=submit]");
      if (!botao || botao.tagName !== "BUTTON") return;
      // Depois do React ler o formulário: só então trava o botão.
      window.setTimeout(() => {
        if (!botao.dataset.textoEnviando) botao.dataset.textoEnviando = form.method.toLowerCase() === "get" ? "Carregando…" : "Salvando…";
        botao.style.setProperty("--cor-enviando", getComputedStyle(botao).color);
        botao.setAttribute("data-enviando", "");
        botao.setAttribute("aria-busy", "true");
      }, 0);
      // A tela foi atualizada pela resposta (mesmo sem mudar o endereço): terminou.
      window.setTimeout(() => {
        const obs = new MutationObserver(() => {
          obs.disconnect();
          terminar();
        });
        obs.observe(document.body, { childList: true, subtree: true });
        window.setTimeout(() => obs.disconnect(), 20_000);
      }, 150);
    }

    // Ação que terminou sem mudar de tela: o React limpa o formulário.
    const aoLimpar = () => terminar();

    document.addEventListener("click", aoClicar, true);
    document.addEventListener("submit", aoEnviar);
    document.addEventListener("reset", aoLimpar, true);
    window.addEventListener("pageshow", aoLimpar);
    return () => {
      document.removeEventListener("click", aoClicar, true);
      document.removeEventListener("submit", aoEnviar);
      document.removeEventListener("reset", aoLimpar, true);
      window.removeEventListener("pageshow", aoLimpar);
    };
  }, []);

  return <div ref={barra} className="barra-carregando" role="progressbar" aria-hidden="true" />;
}

export default function Retorno() {
  return (
    <Suspense fallback={null}>
      <RetornoInterno />
    </Suspense>
  );
}
