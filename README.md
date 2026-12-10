# ILPI Sistema

Sistema de gestão operacional da ILPI. A fase 1 cobre equipe, residentes e tarefas da rotina com foto de evidência, funcionando no celular mesmo sem internet.

## O que a fase 1 faz

- **Colaborador (celular):** vê só as tarefas da sua área e turno, separadas em devolvidas, atrasadas, para agora, mais tarde e feitas. Registra "fiz" com foto tirada pela câmera do app, ou "não consegui" com o motivo. Sem internet, o registro fica guardado no celular e é enviado sozinho quando a conexão volta.
- **Supervisor e responsável técnico:** painel do dia por área, lista do que aguarda conferência, fotos de cada registro, aprovar ou devolver com comentário.
- **Administração:** cadastro de equipe (login individual, área, turno, função), residentes (com grau de dependência da RDC 502 e autorização de imagem), áreas e tarefas da rotina. Uma tarefa pode ser criada de uma vez para vários residentes, como o banho de cada idoso.
- **Regras garantidas pelo banco:** registros de execução, fotos e conferências não podem ser editados nem apagados. Uma correção é sempre um novo registro. Cada pessoa só vê o que a sua função permite (Row Level Security).

## Tecnologia

- Next.js 16 (App Router) como app web instalável (PWA), com service worker e fila offline em IndexedDB.
- Supabase: Postgres, login, armazenamento das fotos (bucket privado `evidencias`).
- Hospedagem sugerida: Vercel.

## Como colocar no ar

1. **Supabase:** crie um projeto na região São Paulo (`sa-east-1`).
   - Em *Database > Extensions*, ative `pg_cron` (gera as tarefas todo dia à meia-noite).
   - Em *Authentication > Sign In / Providers*, desligue **Allow new users to sign up**. Só o administrador cria logins.
   - Aplique as migrações, em ordem, pelo SQL Editor ou com a CLI (`supabase db push`): `supabase/migrations/*.sql`. Depois rode `supabase/seed.sql` para criar as áreas iniciais.
2. **Variáveis:** copie `.env.example` para `.env.local` e preencha com os dados de *Settings > API* do Supabase.
3. **Primeiro administrador:**
   ```bash
   npm install
   node --env-file=.env.local scripts/criar-admin.mjs "Seu Nome" seu.usuario senha-forte
   ```
4. **Vercel:** importe o repositório e cadastre as mesmas variáveis do `.env.local`. A `SUPABASE_SERVICE_ROLE_KEY` fica só no servidor.
5. **Celulares:** abra o endereço do app no navegador e use "Adicionar à tela inicial". Abra uma vez com internet para que ele funcione depois sem conexão.

Antes de a equipe usar com celular próprio, colete os termos em `docs/`:
- `docs/termo-uso-celular-proprio.md`, assinado por cada colaborador.
- `docs/autorizacao-imagem-residente.md`, assinado por cada residente ou responsável.

## Desenvolvimento

```bash
npm install
npm run dev        # app em http://localhost:3000 (precisa do .env.local)
npm test           # testes da lógica do app (fila offline, prazos, validações)
npm run lint       # checagem de tipos
npm run test:db    # aplica as migrações num Postgres temporário e testa regras e permissões
```

`npm run test:db` precisa do PostgreSQL instalado localmente e deve rodar como usuário comum (não root).

## Estrutura

- `supabase/migrations/`: banco, regras de acesso e funções (`gerar_tarefas`, `registrar_execucao`, `conferir_tarefa`).
- `supabase/tests/`: testes SQL das regras.
- `app/cardapio`: cardápio semanal da nutricionista (envio do PDF, conferência, publicação). Ao publicar, `publicar_cardapio` cria as tarefas da cozinha, de ajuda na refeição e de véspera. `lib/cardapio.ts` lê a tabela do PDF feito no Excel.
- `app/nutricao`: nutricionista no prontuário (MAN a cada 2 meses, estado do idoso, observação, receituário com suplementos que entram na medicação após aprovação da enfermeira, pedido de exames). Documentos saem para imprimir ou salvar em PDF pelo navegador.
- `app/tarefas`: tela do colaborador. `app/painel`: supervisor. `app/admin`: cadastros.
- `lib/offline/`: fila de registros no celular e envio ao Supabase.
- `public/sw.js`: service worker que guarda o app para uso sem internet.
