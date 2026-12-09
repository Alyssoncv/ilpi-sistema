-- Áreas iniciais da ILPI. Ajuste os nomes pela tela de administração.
insert into public.areas (nome) values
  ('Higiene e banho'),
  ('Cozinha'),
  ('Limpeza'),
  ('Enfermagem'),
  ('Lavanderia')
on conflict (nome) do nothing;
