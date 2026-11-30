# Calendário do MailLead: design

## Múltiplas agendas de uma conta Google — ampliação de 2026-11-29

Rica autorizou continuar após pedir que suas agendas criadas no Google apareçam no app e que seja possível criar novas. São listadas agendas com `accessRole: owner` por `calendarList.list`; não são múltiplas contas nem acesso a agendas de terceiros. Novos escopos mínimos: `calendar.calendarlist.readonly` e `calendar.app.created`, além dos escopos existentes. Conexões antigas mantêm leitura da principal e mostram orientação para Conectar de novo. A autorização ampliada é feita pelo usuário na tela Google.

Preferências por usuário em `booking_rules` guardam exibição inicial, até 25 agendas que bloqueiam e destino das novas reservas. Mudança de bloqueio grava um marcador de atualização: se o cache falha, agendamento fica fechado até uma releitura bem-sucedida, evitando usar a seleção antiga como disponibilidade válida. Criação remota usa claim persistente por usuário/request ID: duplo clique ou repetição retorna o resultado conhecido; resposta perdida não repete a criação automaticamente. O app não altera ACL nem publica a nova agenda; a visibilidade segue as políticas da conta Google. Não criamos agendas reais durante os testes.

Cada reserva mantém seu destino em `google-destination:<user>:<booking>` antes da criação remota; mudança do padrão não desvia remarcações/exclusões. Reservas legadas usam principal. Backups existentes já incluem `booking_rules`; não há novas tabelas nem migrações. A consulta lê até 25 agendas por período e sinaliza as demais. As cores originais são validadas como hexadecimal antes de renderizar.

Documentação: https://developers.google.com/workspace/calendar/api/v3/reference/calendarList/list ; https://developers.google.com/workspace/calendar/api/v3/reference/calendars/insert ; https://developers.google.com/workspace/calendar/api/concepts/events-calendars .

## Visualização de agendas conectadas — 2026-11-29

Pedido de Rica: ao conectar uma agenda, ela deve aparecer no Calendário. `/api/calendar/external` é privado por sessão e usuário, sem cache compartilhado, com intervalo máximo de 100 dias. Lê a agenda principal Google por `events.list` (escopo `calendar.events.owned` já concedido), recorrências expandidas pelo Google, paginação limitada, fuso da conexão e datas de dia inteiro. Não grava os compromissos remotos como eventos locais. Cópias de reservas do MailLead são reconhecidas pelo ID determinístico do Google e omitidas para evitar duplicidade.

A grade de dia, semana, mês e lista inclui eventos externos; caixa por conexão controla apenas exibição. Ocultar não revoga nem altera o bloqueio de reservas. Consulta mostra origem e link Google validado; o editor local, arrastar e redimensionar não atuam nesses eventos. Falhas de leitura ficam visíveis por conexão. Google é relido ao mudar período ou clicar Atualizar agendas. Outlook, ICS e CalDAV mostram intervalos ocupados do cache existente, sem títulos; o alcance e atualização desse cache continuam os da conexão e são explicados no Suporte. Não há descoberta de calendários secundários nem novas permissões OAuth nesta entrega.

Documentação oficial: https://developers.google.com/workspace/calendar/api/v3/reference/events/list .

[Requisitos](requisitos.md) · **design** · [tarefas](tarefas.md)

## Encaixe na arquitetura atual

Mesmo Worker, mesmo banco D1 (com PostgreSQL e MySQL), mesma fila e mesmo cron. Nada de serviço novo obrigatório. Regras do `CLAUDE.md` valem: toda mudança de esquema tem migração nos três dialetos; binding só por `getEnv()`; tipos e funções puras em arquivos `*-types.d.ts` e `*-utils.ts`.

```
src/app/(calendar)/…           telas internas (menu próprio)
src/app/book, src/app/c        páginas públicas
src/app/api/booking, …/public  APIs internas e públicas
src/lib/booking/               regras: vagas, reserva, ciclo, mensagens
src/lib/booking/payments/      contrato de pagamento + stripe
src/lib/integrations/          conexões OAuth + google, microsoft, zoom, caldav, ics
src/lib/messaging/sms/         contrato de SMS + provedor
```

## Idioma e fontes

- Hoje `DEFAULT_LOCALE` significa duas coisas: o idioma padrão e o catálogo embutido que serve de reserva (inglês). Separar em `DEFAULT_LOCALE = "pt-BR"` e `FALLBACK_LOCALE = "en"`, sem aumentar o Worker (o catálogo `pt-BR` continua como arquivo estático) e atualizar `tests/i18n.test.mjs` e `docs/localization.md`.
- Textos fixos em inglês no servidor (título do evento da reserva, confirmação padrão, páginas públicas) passam pelo tradutor.
- Fontes por `next/font` em `src/app/layout.tsx`, expostas por variáveis CSS; trocar de fonte fica em um lugar só. Proposta: **Inter** no texto e **Plus Jakarta Sans** nos títulos, com amostra antes de fechar.

## Dados

Tabelas existentes (`calendar_events`, `booking_events`, `booking_confirmation_templates`) continuam. Novas, por onda:

| Tabela | Guarda |
|---|---|
| `calendars` | calendários do usuário (nome, cor, visível, bloqueia) |
| `availability_schedules`, `availability_overrides` | agendas salvas, datas específicas, folgas |
| `booking_rules` | antecedência, janela, folgas, limites (1 por tipo) |
| `booking_questions` | perguntas do tipo |
| `bookings` | a reserva como entidade: estado, cliente, respostas, token, eventos criados |
| `booking_guests` | clientes e histórico |
| `booking_messages` | modelos e fila de envios com chave única |
| `booking_pages`, `booking_reviews` | páginas e avaliações |
| `integration_connections` | contas conectadas, tokens cifrados |
| `external_busy` | cache de horários ocupados externos |
| `payments`, `coupons`, `booking_packages` | cobranças, cupons, saldo de pacotes |
| `teams`, `team_members`, `polls`, `poll_votes` | equipes e enquetes |

Colunas novas em tabelas existentes são opcionais: sem a migração aplicada o app continua funcionando como antes (padrão `isMissingTableError` / `isMissingColumnError`). `calendar_events` tem gatilhos de DAV: coluna nova exige recriar os gatilhos (`tests/dav-change-log.test.mjs` cobra). Backup e restauração incluem as tabelas novas; caches e filas derivadas ficam de fora.

## Estados da reserva

```
iniciada ─► aguardando_pagamento ─► aguardando_aprovação ─► confirmada ─► concluída
   │                │ (expira)               │ (recusada)        ├─► cancelada
   └────────────────┴─► expirada             └─► recusada        ├─► remarcada ─► confirmada
                                                                 └─► ausente
```

Cada transição é um UPDATE condicional (só anda se o estado anterior ainda for o esperado) e dispara um evento interno, consumido por mensagens, calendário externo, vídeo, Marketing e webhooks.

## Vagas sem duplicidade

Cálculo puro (`availableBookingSlots`) recebe: agenda, regras, eventos locais, ocupados externos e reservas pendentes. A gravação continua em uma única instrução condicional, como hoje em `createBookedCalendarEvents`, estendida para vagas de grupo, folgas e seguradas de pagamento. Hoje essa instrução só confere eventos sem repetição: a onda 3 cobre os recorrentes na mesma garantia.

## Mensagens

Ao confirmar, o app grava os envios futuros em `booking_messages` com chave única (reserva, modelo, momento). O cron de 1 minuto pega os vencidos com UPDATE condicional e envia pela fila. Cancelar ou remarcar apaga os pendentes. E-mail usa o envio do app e respeita a lista de supressão; mensagens da reserva são transacionais, sem rastreio por padrão.

## Integrações

Decisão de Rica em 2026-11-29: manter apenas Stripe para cobrança no MailLead. Hotmart e Ticto saíram do escopo antes de qualquer integração ser implementada. PayPal é uma possibilidade futura, sem implementação autorizada. Os nomes reservados no enum persistido são legado do planejamento e não habilitam provedores.

- Um contrato por tipo: `CalendarProvider` (ocupados, criar, atualizar, excluir), `MeetingProvider` (link), `PaymentProvider` (iniciar, interpretar aviso, reembolsar), `SmsProvider` (enviar, situação). Adicionar provedor não mexe no fluxo de reserva.
- OAuth com `state` de uso único e PKCE onde houver. Tokens cifrados com a chave `CONFIG_ENCRYPTION_KEY`; nunca voltam à tela nem aos logs.
- **Stripe:** Checkout hospedado ou elementos do Stripe; confirmação só por webhook com assinatura. Pix depende de a conta Stripe estar habilitada: conferir antes da onda 6.
- **Google:** pedir o menor escopo possível. Com o app em modo de teste o Google expira o acesso em poucos dias, então publicar em produção antes de depender dele.
- Antes de cada integração, ler a documentação oficial atual do provedor.

### Campos por provedor (conferir de novo na onda)

Implementação da onda 5 (2026-11-29): conexões e metadados de sincronização reutilizam `booking_rules`, preservando os três bancos e backups existentes, sem tabelas novas. CalDAV usa `calendar-query REPORT` somente leitura, URL direta da coleção, autenticação Basic sobre HTTPS e senha de aplicativo; proíbe redirecionamentos com credenciais. Microsoft usa `calendarView` (contas pessoais e profissionais), `Calendars.ReadWrite` delegado e PKCE; não usa `getSchedule`, que não atende contas pessoais. Zoom usa OAuth confidencial de usuário (Client ID + segredo); PKCE público tem outro tipo de cliente no Zoom e não é usado neste fluxo. Tokens de acesso/refresh são cifrados juntos; a renovação tem trava curta no banco para impedir gastar o mesmo refresh token rotativo em dois Workers. Criações remotas têm claim persistido por reserva; uma resposta perdida exige conferência no provedor, sem repetição automática. Links de início de anfitrião do Zoom nunca são guardados. Calendários padrão apenas para Google/Microsoft, uma conta de cada por pessoa; vídeo gerado apenas para reuniões individuais. Contas reais ainda não verificadas.

Documentação oficial consultada nesta implementação:
- CalDAV: https://www.rfc-editor.org/rfc/rfc4791 (seção 7.8).
- Microsoft OAuth: https://learn.microsoft.com/entra/identity-platform/v2-oauth2-auth-code-flow
- Microsoft calendarView: https://learn.microsoft.com/graph/api/calendar-list-calendarview?view=graph-rest-1.0
- Microsoft criação de eventos/Teams: https://learn.microsoft.com/graph/api/user-post-events?view=graph-rest-1.0
- Zoom OAuth: https://developers.zoom.us/docs/integrations/oauth/
- Zoom PKCE e distinção de clientes: https://developers.zoom.us/docs/integrations/PKCE/
- Zoom criação, alteração, exclusão e escopos: https://developers.zoom.us/docs/api/meetings/

| Provedor | Campos | Aviso recebido | Documentação |
|---|---|---|---|
| Stripe | chave secreta (de preferência restrita), segredo do webhook (`whsec_`) | cabeçalho `Stripe-Signature` sobre o corpo bruto; Pix só confirma em `checkout.session.async_payment_succeeded` | https://docs.stripe.com/webhooks |
| Google | ID e segredo do cliente OAuth | OAuth | documentação da Google Calendar API |
| Microsoft | ID do locatário, ID e segredo do aplicativo | OAuth | Microsoft Graph |
| Zoom | ID e segredo do aplicativo | OAuth | Zoom App Marketplace |
| Pixels e analytics | identificador de cada um | não se aplica | de cada provedor |


## Incorporação em outros sites

### Pagamentos avulsos — implementação inicial de 2026-11-29

`booking_payments` mantém uma linha por reserva, com valor em centavos/moeda esperados, ID do checkout, estado e prazo; o token para o e-mail posterior fica cifrado. Incluída em backups depois de `bookings`, compatível com backups antigos e bancos ainda sem a migração. Novas migrações SQLite 0105 e PostgreSQL/MySQL 0029. O gerador SQLite partia de snapshot anterior às migrações manuais: o SQL novo foi limitado à tabela de pagamentos e numerado depois de 0104; nenhum SQL aplicado foi alterado, e o snapshot novo cobre o esquema atual.

Tipos pagos só podem ser configurados pelo administrador principal e exigem Stripe e migração disponíveis. Preço sai do servidor; o valor e a moeda do webhook precisam coincidir com o snapshot da reserva. O fluxo reserva os eventos locais atomicamente (inclusive vagas de grupo), registra a reserva como `awaiting_payment` e só então cria o Checkout com chave de idempotência por reserva. Em caso de resposta perdida, não confirma nem libera cedo um checkout que pode existir; o prazo libera o horário. Uma rejeição explícita libera a reserva. Holds sem linha de pagamento também expiram.

Checkout é hospedado pelo Stripe, aberto por link em nova aba para funcionar no iframe. Primeira etapa aceita cartão e moedas de duas casas decimais BRL/USD/EUR. O prazo é 31 minutos para respeitar o mínimo de 30 minutos do Stripe com margem de comunicação; início da reunião deve estar a mais de 32 minutos. Não foi habilitado Pix sem verificar a conta.

Somente o webhook autenticado (HMAC SHA-256 do corpo bruto limitado, tolerância de 5 minutos, modo teste/produção e vínculo de sessão/reserva) pode marcar pago. Voltar do checkout nunca confirma. Um UPDATE condicional confirma uma vez ou encaminha à aprovação; avisos repetidos não reenviam a confirmação. Falha de envio fica registrada na reserva. Pagamento após liberar o horário vira `late_paid`, sem retomar um horário possivelmente vendido a outra pessoa; o dono confere atendimento/reembolso manualmente no Stripe. Cancelar uma reserva não faz reembolso automático nesta etapa.

O formulário continua registrando consentimento de Marketing, com etiqueta de pagamento pendente; confirmação de pagamento muda a etiqueta. Se o pagamento ocorre antes do duplo opt-in, a etiqueta é reconciliada após a confirmação do e-mail, sem criar consentimento pelo pagamento. Nenhum dado de cartão é guardado pelo app.

Documentação consultada: https://docs.stripe.com/api/checkout/sessions/create ; https://docs.stripe.com/events/manage-webhook-endpoints ; https://docs.stripe.com/checkout/fulfillment ; https://docs.stripe.com/payments/checkout/managing-limited-inventory . Versão de API da integração: `2026-11-18.endive`.

Hoje `src/lib/security/headers.ts` envia `frame-ancestors 'self'` e `X-Frame-Options: SAMEORIGIN`. Criar a rota `/embed/…`, única com cabeçalhos próprios (`frame-ancestors` com os domínios do dono, ou todos, e sem `X-Frame-Options`). Ela não usa cookie de sessão nem expõe nada além do agendamento. Um script pequeno ajusta a altura por `postMessage`. Pagamento que não pode rodar em iframe abre em nova aba.

## Segurança

- Endpoints públicos com limite de tentativas, Turnstile, validação de tamanho e tipo. Como todo envio cria contato de marketing, a proteção contra robôs entra na mesma tarefa dessa ligação.
- Links de cancelar/remarcar com token aleatório, guardado como hash, com validade.
- Webhooks recebidos: assinatura, tolerância de relógio, idempotência por identificador do evento.
- Webhooks enviados: o mesmo mecanismo que já existe para e-mail.
- Endereços informados pelo usuário (ICS, CalDAV, redirecionamento): só HTTPS e sem alcançar rede interna.
- Descrições formatadas e textos de clientes são higienizados antes de exibir.
- Pixels de medição só carregam após consentimento; a política de segurança de conteúdo é aberta apenas para os domínios ligados.

## Bloqueios herdados

A edição de vários anfitriões hoje exige licença do projeto original. O projeto é AGPL, que permite modificar; a onda 1 remove essa trava **somente no agendamento** (P1). As demais travas de licença do app ficam como estão até decisão do dono.

## Domínio próprio

Como no rastreio de aberturas: o dono anexa o domínio ao Worker no painel Cloudflare e o app apenas o reconhece. Um host de página pública não dá acesso ao painel.
