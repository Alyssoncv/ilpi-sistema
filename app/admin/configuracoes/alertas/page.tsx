import AtivarAlertas from "@/components/AtivarAlertas";
import Moldura from "@/components/Moldura";
import TopoConfig from "@/components/config/TopoConfig";
import { exigirPerfil } from "@/lib/sessao";

export default async function ConfigAlertas() {
  const perfil = await exigirPerfil(["admin"]);
  return (
    <Moldura perfil={perfil} atual="/admin/configuracoes">
      <main className="mx-auto max-w-3xl space-y-4 p-4 pb-16 md:p-6">
        <TopoConfig
          titulo="Alertas no celular"
          descricao="Cada pessoa liga os alertas no próprio aparelho. A equipe liga pela tela Saúde do celular dela."
        />
        <AtivarAlertas perfilId={perfil.id} />
      </main>
    </Moldura>
  );
}
