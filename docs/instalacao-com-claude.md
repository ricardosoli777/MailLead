# Instalar o MailLead com o Claude de assistente

O [Claude Code](https://code.claude.com/docs/en/setup) roda no seu computador, lê este guia e executa a instalação com você, um passo de cada vez. Você só faz o que é seu: entrar nas contas, criar chaves e senhas e aprovar cada ação.

## Antes de começar

| Você precisa de | Observação |
| --- | --- |
| Conta Cloudflare com o seu domínio | O DNS do domínio precisa estar na Cloudflare. Para enviar e-mail pela Cloudflare é preciso o plano Workers Paid. O R2 pede um meio de pagamento cadastrado |
| [Node.js](https://nodejs.org/) 22.18 ou mais novo (ou 24.11+) | Confira com `node -v` |
| [Git](https://git-scm.com/downloads) | Confira com `git --version` |
| Claude Code | Precisa de um plano Claude ou de créditos de API. [Como instalar](https://code.claude.com/docs/en/setup) |
| Conta Amazon SES | Só para o Marketing. Pode ficar para depois |

> Se o seu domínio já recebe e-mail em outro serviço (Google Workspace, Microsoft 365 e outros), conectar o domínio ao MailLead **troca os registros MX** e o e-mail passa a chegar aqui. Em caso de dúvida, comece com um domínio ou subdomínio de teste.

## Como começar

1. Abra o terminal em uma pasta sua e baixe o projeto:

```bash
git clone https://github.com/ricardosoli777/MailLead.git
cd MailLead
claude
```

2. Cole este pedido no Claude:

```text
Leia docs/instalacao-com-claude.md e instale o MailLead comigo, na minha conta Cloudflare.
Siga o guia na ordem, um passo por vez: explique em linguagem simples o que vai fazer,
execute, confira o resultado e só então passe para o próximo.
Nunca me peça senha, token ou chave no chat: quando precisar de um, diga o comando que
eu mesmo vou rodar em outro terminal.
Pergunte antes de qualquer ação que apague algo ou mude o DNS ou o e-mail do meu domínio.
```

Se algo falhar, cole a mensagem de erro no Claude (sem chaves nem senhas).

## Regras de segurança

- **Chaves e senhas nunca vão para o chat**, para um arquivo do repositório ou para um comando como argumento.
- Segredos são cadastrados por você com `npx wrangler secret put NOME`, em um terminal separado: o valor é pedido na hora e não aparece.
- Os `database_id` da sua conta ficam só no seu computador. Não faça commit deles em um repositório público.
- Depois de publicar, abra `/setup` **na mesma hora**: quem abrir primeiro cria o administrador.

---

## Roteiro para o assistente

Instruções para o Claude (ou outro agente) conduzir a instalação. Quem prefere instalar sozinho pode seguir os mesmos passos.

### Como conduzir

- Um passo por vez. Antes: dizer o que vai ser feito. Depois: mostrar o resultado e confirmar que deu certo.
- Não ler, pedir, imprimir ou gravar segredos. Para `secret put`, pedir que a pessoa rode o comando em um terminal próprio (não pelo atalho `!` do Claude Code, que traz a saída para a conversa) e avise quando terminar.
- Perguntar antes de criar recursos, publicar, mudar DNS ou apagar qualquer coisa. Recurso que já existe com o mesmo nome: perguntar se é para reaproveitar. Nunca recriar um banco que tem dados.
- Não renomear o Worker (`mailflare`) nem os bindings.
- Não fazer commit nem push.

### Passo 1: conferir o computador

```bash
node -v
git --version
npm install
```

Node precisa ser 22.18+, 24.11+ ou 26+. Rodar dentro da pasta do projeto.

### Passo 2: entrar na Cloudflare

```bash
npx wrangler login
npx wrangler whoami
```

O login abre o navegador e a pessoa autoriza. Se houver mais de uma conta, confirmar qual é a que tem o domínio.

### Passo 3: criar os recursos

```bash
npx wrangler d1 create mailflare
npx wrangler d1 create maillead-marketing
npx wrangler r2 bucket create mailflare-raw
npx wrangler queues create mailflare-inbound
npx wrangler queues create mailflare-outbound
npx wrangler queues create mailflare-agent
```

Se o Wrangler perguntar se deve alterar o arquivo de configuração, responder que não: o passo 4 faz isso.

### Passo 4: ligar os bancos em `wrangler.jsonc`

Em `d1_databases`:

- no binding `DB`, **acrescentar** `"database_id"` com o ID do banco `mailflare`;
- no binding `MARKETING_DB`, **trocar** o `"database_id"` que já está no arquivo (é de outra conta) pelo ID do banco `maillead-marketing` da pessoa.

Conferir os IDs com `npx wrangler d1 list`.

### Passo 5: publicar

```bash
npm run deploy
npx wrangler d1 migrations apply MARKETING_DB --remote
```

Anotar o endereço `*.workers.dev` que o comando mostra. As tabelas do banco principal são criadas depois, pela tela `/setup`.

### Passo 6: criar o token que o app usa (a pessoa faz)

No painel: **Manage Account → Account API Tokens → Create Token**, com as permissões descritas em [deployment.md](deployment.md#step-1-setup-cf_token): DNS (Edit), Zone (Read), Zone Settings (Edit) e Email Routing Rules (Edit) nos domínios que vai conectar; Email Sending (Edit) se for enviar pela Cloudflare.

Depois, no terminal da pessoa:

```bash
npx wrangler secret put CF_TOKEN
```

### Passo 7: domínio do aplicativo e demais segredos

1. No painel, em **Workers & Pages → mailflare → Settings → Domains & Routes**, a pessoa adiciona um domínio personalizado, por exemplo `mail.seudominio.com.br`.
2. A pessoa cadastra:

```bash
npx wrangler secret put APP_URL                 # https://mail.seudominio.com.br
npx wrangler secret put CONFIG_ENCRYPTION_KEY   # um texto longo e aleatório
```

Para gerar o texto aleatório, a pessoa roda no próprio terminal e guarda em um cofre de senhas:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Opcionais, que podem ficar para depois:

- **Notificações no celular:** `npm run push:keys` gera o par; cadastrar `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` (um `mailto:`). Guardar as mesmas chaves para sempre.
- **Proteção contra robôs (Turnstile):** criar o widget no painel e cadastrar `TURNSTILE_SITE_KEY` e `TURNSTILE_SECRET_KEY`, as duas juntas.

### Passo 8: criar o administrador (a pessoa faz)

1. Abrir `https://mail.seudominio.com.br/setup`.
2. Deixar a tela conferir a configuração e criar o banco.
3. Criar o administrador com senha forte.
4. Em **Configurações → Segurança**, ativar uma chave de acesso ou o aplicativo autenticador.

### Passo 9: conectar o domínio e testar

Antes, avisar sobre a troca dos registros MX e pedir confirmação.

1. No app, informar o domínio, deixar a configuração de rotas e DNS terminar e criar a primeira caixa.
2. Enviar um e-mail de outro serviço para o novo endereço e conferir que chegou.
3. Responder e conferir que a resposta chegou (e não caiu no spam).

### Passo 10: Marketing (opcional)

Só o administrador principal vê o Marketing. Seguir a seção [Amazon SES](../README.md#amazon-ses) do README e [envio.md](marketing/envio.md): pedir a saída do *sandbox*, verificar o subdomínio de marketing, criar um usuário IAM só para o app com o mínimo de permissões e cadastrar a chave **na tela** (Marketing → Envio). Nunca usar a chave da conta raiz.

### Conferência final

- [ ] Envia e recebe e-mail no domínio
- [ ] Segunda etapa ou chave de acesso ativa no administrador
- [ ] Backup agendado em Administração → Backups
- [ ] `git status` não mostra segredos; `wrangler.jsonc` com os IDs não foi publicado em repositório público

Dentro do app, o botão **Suporte** (canto inferior direito) responde onde fica cada coisa.

## Atualizar depois

```bash
git stash          # guarda os seus IDs do wrangler.jsonc
git pull
git stash pop
npm install
npx wrangler d1 migrations apply MARKETING_DB --remote
npm run deploy
```

Depois, em **Administração → Visão geral**, aplicar as atualizações do banco principal, se houver.

## Problemas comuns

| Sintoma | O que conferir |
| --- | --- |
| `database_id` inválido ou sem acesso | O ID do `MARKETING_DB` ainda é o que veio no arquivo (passo 4) |
| Publicação reclama de fila ou bucket | Os recursos do passo 3 existem, com os mesmos nomes |
| `/setup` diz que faltam credenciais | `CF_TOKEN` cadastrado, sem a palavra `Bearer` |
| Domínio não conecta | O token alcança esse domínio e o domínio está na mesma conta |
| E-mail não chega | Email Routing ativo no domínio e Worker com o nome `mailflare` |

Mais casos em [troubleshooting.md](troubleshooting.md).
