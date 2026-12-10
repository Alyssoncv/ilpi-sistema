import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { CABECALHO_ATIVIDADE, COOKIE_ATIVIDADE } from "@/lib/sessao-regras";

/**
 * Renova a sessão a cada navegação, registra a última atividade e manda para o login
 * quem não tem sessão. Uma falha passageira ao falar com o Supabase não derruba a sessão:
 * só redireciona quando realmente não há login.
 */
export async function proxy(request: NextRequest) {
  const atividadeAnterior = request.cookies.get(COOKIE_ATIVIDADE)?.value ?? "";
  request.headers.set(CABECALHO_ATIVIDADE, atividadeAnterior);

  let resposta = NextResponse.next({ request: { headers: request.headers } });
  const sb = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (lista) => {
        for (const { name, value } of lista) request.cookies.set(name, value);
        resposta = NextResponse.next({ request: { headers: request.headers } });
        for (const { name, value, options } of lista) resposta.cookies.set(name, value, options);
      },
    },
  });
  const {
    data: { user },
    error,
  } = await sb.auth.getUser();

  const caminho = request.nextUrl.pathname;
  const publico = caminho.startsWith("/login") || caminho === "/offline";
  const semSessao = !user && (!error || error.name === "AuthSessionMissingError" || error.status === 401 || error.status === 403);
  if (semSessao && !publico) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }
  if (error && !semSessao) console.error("proxy: falha ao validar sessão", error.name, error.status, error.message);

  if (user) {
    resposta.cookies.set(COOKIE_ATIVIDADE, String(Date.now()), {
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: request.nextUrl.protocol === "https:",
      maxAge: 400 * 24 * 60 * 60,
    });
  }
  return resposta;
}

export const config = {
  // Ignora arquivos estáticos, o service worker, o manifest e a rota de alertas (protegida por chave própria).
  matcher: ["/((?!_next/static|_next/image|sw.js|manifest.webmanifest|icon.*|favicon.ico|api/alertas).*)"],
};
