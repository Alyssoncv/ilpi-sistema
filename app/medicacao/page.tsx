import Moldura from "@/components/Moldura";
import MedicacaoDia from "@/components/medicacao/MedicacaoDia";
import { exigirMedicacao } from "@/lib/sessao";

export default async function PaginaMedicacao() {
  const { perfil, acesso } = await exigirMedicacao();
  return (
    <Moldura perfil={perfil} atual="/medicacao">
      <MedicacaoDia perfilId={perfil.id} podeDar={acesso.darDose} podeConferir={acesso.cadastrar} />
    </Moldura>
  );
}
