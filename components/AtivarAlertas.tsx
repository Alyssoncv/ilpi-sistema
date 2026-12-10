"use client";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";

type Estado = "carregando" | "sem_suporte" | "iphone_instalar" | "bloqueado" | "desligado" | "ligado";

function base64ParaBytes(b64: string): Uint8Array<ArrayBuffer> {
  const padrao = (b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const bruto = atob(padrao);
  const bytes = new Uint8Array(new ArrayBuffer(bruto.length));
  for (let i = 0; i < bruto.length; i++) bytes[i] = bruto.charCodeAt(i);
  return bytes;
}

function nomeAparelho(): string {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua)) return "iPhone";
  if (/Android/.test(ua)) return "Android";
  if (/Windows/.test(ua)) return "Computador Windows";
  if (/Mac/.test(ua)) return "Mac";
  return "Outro aparelho";
}

/** Botão para o colaborador receber alertas das tarefas no celular. */
export default function AtivarAlertas({ perfilId }: { perfilId: string }) {
  const [estado, setEstado] = useState<Estado>("carregando");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  useEffect(() => {
    (async () => {
      const ios = /iPhone|iPad/.test(navigator.userAgent);
      const instalado = window.matchMedia("(display-mode: standalone)").matches;
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setEstado(ios && !instalado ? "iphone_instalar" : "sem_suporte");
        return;
      }
      if (Notification.permission === "denied") return setEstado("bloqueado");
      const reg = await navigator.serviceWorker.getRegistration();
      const insc = await reg?.pushManager.getSubscription();
      setEstado(insc && Notification.permission === "granted" ? "ligado" : "desligado");
    })().catch(() => setEstado("sem_suporte"));
  }, []);

  async function ativar() {
    setErro(null);
    setOcupado(true);
    try {
      const permissao = await Notification.requestPermission();
      if (permissao !== "granted") {
        setEstado(permissao === "denied" ? "bloqueado" : "desligado");
        return;
      }
      const resp = await fetch("/api/alertas/chave");
      if (!resp.ok) throw new Error("Os alertas ainda não foram configurados no servidor. Avise o administrador.");
      const { chave } = (await resp.json()) as { chave: string };
      const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
      await navigator.serviceWorker.ready;
      let insc = await reg.pushManager.getSubscription();
      if (insc) {
        // Se a chave do servidor mudou, a inscrição antiga não funciona mais.
        const atual = insc.options.applicationServerKey;
        const nova = base64ParaBytes(chave);
        const igual = atual && new Uint8Array(atual).every((b, i) => b === nova[i]) && atual.byteLength === nova.length;
        if (!igual) {
          await insc.unsubscribe();
          insc = null;
        }
      }
      insc ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64ParaBytes(chave) });
      const json = insc.toJSON();
      const { error } = await supabaseNavegador()
        .from("push_inscricoes")
        .upsert(
          { perfil_id: perfilId, endpoint: insc.endpoint, p256dh: json.keys?.p256dh, auth: json.keys?.auth, aparelho: nomeAparelho() },
          { onConflict: "endpoint" },
        );
      if (error) throw new Error("Não foi possível salvar. Se outra pessoa usava este celular, peça ao administrador para liberar.");
      setEstado("ligado");
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não foi possível ativar os alertas.");
    } finally {
      setOcupado(false);
    }
  }

  async function desativar() {
    setOcupado(true);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const insc = await reg?.pushManager.getSubscription();
      if (insc) {
        await supabaseNavegador().from("push_inscricoes").delete().eq("endpoint", insc.endpoint);
        await insc.unsubscribe();
      }
      setEstado("desligado");
    } finally {
      setOcupado(false);
    }
  }

  if (estado === "carregando" || estado === "sem_suporte") return null;

  if (estado === "ligado") {
    return (
      <p className="flex items-center justify-between gap-3 px-1 text-xs text-slate-500">
        <span>Alertas ligados neste celular.</span>
        <button className="min-h-8 underline" onClick={desativar} disabled={ocupado}>
          Desligar
        </button>
      </p>
    );
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm">
      {estado === "desligado" && (
        <div className="flex items-center justify-between gap-3">
          <span>Receber aviso das tarefas no celular</span>
          <button
            className="min-h-10 shrink-0 rounded-lg bg-teal-700 px-3 text-sm font-semibold text-white disabled:opacity-50"
            onClick={ativar}
            disabled={ocupado}
          >
            {ocupado ? "Ativando..." : "Ativar"}
          </button>
        </div>
      )}
      {estado === "bloqueado" && (
        <details>
          <summary className="cursor-pointer py-1">Alertas bloqueados neste celular. Como liberar</summary>
          <p className="mt-1 text-slate-600">
            Nas configurações do navegador, abra Notificações e permita este site. Depois recarregue a página.
          </p>
        </details>
      )}
      {estado === "iphone_instalar" && (
        <details>
          <summary className="cursor-pointer py-1">Receber aviso das tarefas no iPhone</summary>
          <p className="mt-1 text-slate-600">
            Toque em Compartilhar, depois em &quot;Adicionar à Tela de Início&quot;. Abra o app pelo ícone e ative os
            alertas aqui (precisa de iOS 16.4 ou mais novo).
          </p>
        </details>
      )}
      {erro && <p className="mt-1 text-rose-700">{erro}</p>}
    </div>
  );
}
