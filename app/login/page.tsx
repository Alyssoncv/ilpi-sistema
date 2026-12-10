"use client";
import { useEffect, useState } from "react";
import { supabaseNavegador } from "@/lib/supabase/client";
import { usuarioParaEmail } from "@/lib/tarefas";

const DOMINIO = process.env.NEXT_PUBLIC_DOMINIO_LOGIN || "equipe.ilpi.app";

export default function Login() {
  const [usuario, setUsuario] = useState("");
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    // Login válido, mas sem perfil ativo no sistema: encerra a sessão e explica.
    const motivo = new URLSearchParams(window.location.search).get("erro");
    const mensagens: Record<string, string> = {
      inativo: "Seu usuário não tem acesso ativo ao sistema. Fale com o administrador.",
      expirada: "Por segurança, entre de novo: você ficou mais de 12 horas sem usar o sistema.",
    };
    if (motivo && mensagens[motivo]) {
      supabaseNavegador().auth.signOut();
      setErro(mensagens[motivo]);
    }
  }, []);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    setEnviando(true);
    const { error } = await supabaseNavegador().auth.signInWithPassword({
      email: usuarioParaEmail(usuario, DOMINIO),
      password: senha,
    });
    setEnviando(false);
    if (error) {
      setErro(navigator.onLine ? "Usuário ou senha incorretos." : "Sem internet. Conecte-se para entrar.");
      return;
    }
    window.location.href = "/";
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="text-center">
        <img src="/icon.svg" alt="" className="mx-auto h-16 w-16" />
        <h1 className="mt-3 text-2xl font-bold">ILPI</h1>
        <p className="text-slate-600">Entre com seu usuário e senha</p>
      </div>
      <form onSubmit={entrar} data-sem-retorno className="flex flex-col gap-4">
        <label>
          <span className="rotulo">Usuário</span>
          <input
            className="campo"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            value={usuario}
            onChange={(e) => setUsuario(e.target.value.toLowerCase())}
            required
          />
        </label>
        <label>
          <span className="rotulo">Senha</span>
          <input
            className="campo"
            type="password"
            autoComplete="current-password"
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            required
          />
        </label>
        {erro && <p className="rounded-lg bg-rose-50 p-3 text-rose-800">{erro}</p>}
        <button className="botao" disabled={enviando}>
          {enviando ? "Entrando..." : "Entrar"}
        </button>
      </form>
      <p className="text-center text-sm text-slate-500">Esqueceu a senha? Fale com o supervisor.</p>
    </main>
  );
}
