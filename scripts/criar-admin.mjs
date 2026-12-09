// Cria o primeiro administrador. Uso:
//   node --env-file=.env.local scripts/criar-admin.mjs "Nome Completo" usuario senha
import { createClient } from "@supabase/supabase-js";

const [nome, usuario, senha] = process.argv.slice(2);
if (!nome || !usuario || !senha) {
  console.error('Uso: node --env-file=.env.local scripts/criar-admin.mjs "Nome" usuario senha');
  process.exit(1);
}
if (!/^[a-z0-9._-]{3,40}$/.test(usuario)) {
  console.error("Usuário: 3 a 40 letras minúsculas, números, ponto, traço ou sublinhado.");
  process.exit(1);
}
const dominio = process.env.NEXT_PUBLIC_DOMINIO_LOGIN || "equipe.ilpi.app";
const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});
const { data, error } = await sb.auth.admin.createUser({
  email: `${usuario}@${dominio}`,
  password: senha,
  email_confirm: true,
});
if (error) {
  console.error("Erro ao criar login:", error.message);
  process.exit(1);
}
const { error: e2 } = await sb.from("perfis").insert({ id: data.user.id, nome, usuario, papel: "admin" });
if (e2) {
  await sb.auth.admin.deleteUser(data.user.id);
  console.error("Erro ao criar perfil:", e2.message);
  process.exit(1);
}
console.log(`Administrador criado. Entre com o usuário "${usuario}".`);
