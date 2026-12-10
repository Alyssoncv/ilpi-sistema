import "server-only";
import { supabaseServidor } from "@/lib/supabase/server";
import type { ConfigAgenda } from "@/lib/agenda";

export async function lerConfig(): Promise<ConfigAgenda> {
  const sb = await supabaseServidor();
  const { data, error } = await sb.from("config_agenda").select("*").single();
  if (error) throw new Error(`Configuração da agenda indisponível: ${error.message}`);
  return data as ConfigAgenda;
}
