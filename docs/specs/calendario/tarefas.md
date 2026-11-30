# Calendário do MailLead: ondas e ciclo

[Requisitos](requisitos.md) · [design](design.md) · **tarefas**

## Ciclo de cada tarefa

```
1. Ler o requisito e escrever o teste do aceite
2. Implementar o mínimo
3. Verificar: node --test tests/*.test.mjs · npm run lint · tsc nos arquivos tocados · npm run build
   └─ falhou? voltar ao passo 2
4. Commit na main, push, migrações (se houver) e npm run deploy
5. Conferir em produção, no navegador, claro, escuro e celular
   └─ falhou? voltar ao passo 2
6. Marcar a caixa aqui e anotar o que mudou
```

## Fim de cada onda

- Todos os aceites da onda conferidos em produção.
- Sem erro novo de teste ou lint em relação à base (hoje há falhas conhecidas no lint, registradas no início da onda 1).
- Textos novos em `pt-BR` e inglês nos catálogos.
- Relato curto ao dono com o que testar. **A próxima onda começa com o retorno dele.**

Se a mesma tarefa falhar três voltas no ciclo, parar e levar o problema ao dono.

## Ondas

### Onda 1: base (R1, P1, P2)
- [x] 1.1 `pt-BR` como idioma padrão, com inglês como reserva
- [x] 1.2 Textos fixos em inglês do calendário, da página pública e dos e-mails de reunião traduzidos (faltam mensagens de erro de algumas APIs internas)
- [x] 1.3 Fontes novas no app e nas páginas públicas: Plus Jakarta Sans nos títulos, Inter no texto (escolha do dono). E-mails seguem com fonte padrão dos leitores de e-mail
- [x] 1.4 Menu da seção Calendário (entregue na onda 2; cada item novo aparece quando a função dele funcionar)
- [x] 1.5 Vários anfitriões sem exigir licença (só administrador; limite técnico de 20 por reunião)

### Onda 2: visual novo (R2, R3, R4.1, R13.1)
- [x] 2.1 Desenho das telas: o dono decidiu seguir as capturas de referência, sem rodada de desenho próprio
- [x] 2.1b Moldura nova: menu lateral, painel com cabeçalho, sai a coluna de próximos eventos
- [x] 2.2 Calendário: disponíveis pintados, faixa de horas, dias fechados, linha de dia todo, lista, resumo, busca, semana começando na segunda (o aviso de conectar agenda externa entra na onda 6)
- [x] 2.3 Calendários de agendamento sem limite: o dono explicou que falava dos tipos de reunião, que já não têm limite. Agendas separadas (Trabalho, Pessoal) ficaram de fora a pedido dele
- [x] 2.4 Cartões de tipos de reunião (busca, Todos/Ativos/Inativos, interruptor, link, abrir, compartilhar, duplicar)
- [x] 2.5 Página pública com mês e horários lado a lado, visão em lista e janela de confirmação
- [x] 2.5b Editor de tipo em painel lateral com abas (Detalhes, Disponibilidade, E-mails; Pagamentos, Perguntas, Avançado e Aparência entram com as funções delas)
- [x] 2.6 Painel inicial em Calendário > Início: reuniões em 7 dias, agendamentos em 30 dias, tipos ativos, link, próximos e passos pendentes. Visitas, conversão e receita entram quando forem medidas
- [x] 2.7 Código iframe para páginas externas (R17): um tipo ou a lista, altura automática; só `/embed/` aceita iframe. Botão, janela flutuante e limite de domínios ficam para a onda 3
- [x] 2.8 Formulário de agendamento vira contato do Marketing, com lista escolhida no tipo, aviso e proteção contra robôs (R9.2, R9.5, R9.6). Sem campanha própria: a campanha ou o funil usa a lista. A etiqueta de pagamento entra na onda 6

### Onda 3: disponibilidade e tipos (R4, R5, R6)
- [x] 3.1 Agendas salvas (atualizar muda os tipos ligados), datas específicas com horário extra ou fechado, folgas
- [x] 3.2 Antecedência, janela, intervalo, folgas, limites, "parecer ocupado"
- [x] 3.3 Grupo, convidados, vários locais e durações
- [x] 3.4 Perguntas próprias (construtor de formulários, também na captura do Marketing; exportar respostas fica para a tela de reservas)
- [x] 3.5 Compartilhar: uso único, botão e janela flutuante, assinatura, QR code (limite de domínios do iframe incluído, por dono)

### Onda 4: ciclo da reserva e mensagens (R7, R8 por e-mail e WhatsApp)
- [x] 4.1 Reserva como entidade, com estados; tela de reservas (confirmada, cancelada, ausente; os estados de aprovação e pagamento entram com 4.4 e a onda 6; reservas antigas não são registradas)
- [x] 4.2 Cancelar e remarcar pelo cliente (link secreto na confirmação, prazo por tipo, até 5 remarcações)
- [x] 4.3 Lembretes e mensagens de pós-reunião (por e-mail; WhatsApp e SMS ficam para depois)
- [x] 4.4 Aprovação, lista de espera, verificação de e-mail, bloqueios
- [x] 4.5 Agendar pelo cliente (marcar direto em Reservas, ou link de uso único com validade num tipo fechado)
- [x] 4.6 Exportar e marcar ausência

### Onda 5: Marketing e calendários externos (R9, R10, R11)
- [x] 5.1 Eventos de reserva iniciam fluxos do Marketing, por etiquetas (criada, remarcada, cancelada, ausente, concluída; "paga" entra com a onda 6)
- [ ] 5.2 Tela de chaves e conexões cifradas (R16); URL ICS e CalDAV bloqueando horários. Construído: ICS e CalDAV (URL da coleção + usuário + senha de aplicativo cifrados), teste antes de salvar, releitura, política de falha e aviso (R10.2). Falta conferir CalDAV com uma conta real; descoberta automática da URL não está incluída
- [ ] 5.3 Google Calendar e Meet. Conexão, leitura real e visualização da principal conferidas em produção. Ampliação: listar agendas de propriedade do usuário com nome/cor, preferências de exibição/bloqueio, destino estável de reservas e criação idempotente de agendas no Google. Ampliação testada com rede simulada; requer Conectar de novo para permissões adicionais e aceite com conta real. Ainda faltam múltiplas contas, agendas compartilhadas de terceiros e teste real de escrita/Meet
- [ ] 5.4 Microsoft Outlook e Teams. Construído com OAuth delegado, PKCE, cache de ocupados e cópia/criação/remarcação/exclusão na agenda principal; Teams em reuniões individuais. Testado com respostas simuladas; falta conta real, várias contas e escolha da agenda de destino
- [ ] 5.5 Zoom. Construído com OAuth de usuário, sala individual por reserva, remarcação/exclusão, teste de conexão e proteção contra criação duplicada quando a resposta se perde. Testado com respostas simuladas; falta conta real e salas compartilhadas de grupo

### Onda 6: pagamentos (R12, R16)
- [ ] 6.1 Contrato de pagamento e segurada de horário. Construído: booking_payments nos três bancos e backups, estado aguardando pagamento, hold de 31 minutos com expiração e recuperação de holds órfãos, preço imutável por reserva, confirmação idempotente e tratamento manual de pagamento tardio. Testado localmente; falta aceite com conta real
- [ ] 6.2 Stripe: avulso. Construído: chaves cifradas, teste de API, configuração e guia no Suporte, preço/moeda por tipo do administrador principal, Checkout hospedado em nova aba (cartão), webhook com HMAC/corpo bruto/tempo, aprovação após pagar quando exigida e situação na tela Reservas. Testado com API simulada e webhooks assinados locais; falta validar ponta a ponta com uma conta Stripe de teste. Pix não habilitado
- ~~6.3 Hotmart~~ — cancelado por Rica em 2026-11-29; fora do escopo
- ~~6.4a Ticto~~ — cancelado por Rica em 2026-11-29; fora do escopo
- [ ] 6.4 Cupons
- [ ] 6.5 Pacotes, assinatura e adicionais
- [ ] 6.6 Reembolso e taxa de cancelamento

### Onda 7: páginas e SMS (R13, R8.4) — responder Q2 antes
- [ ] 7.1 Editor estilo landing page com seções, rascunho/publicação e prévia desktop/tablet/celular entregue em B2/B3 (`/calendar/page-editor`). Uma página por usuário; várias páginas independentes continuam pendentes. Não replicar o sistema de temas do TidyCal.
- [ ] 7.2 Aparência clara/escura, cor e imagem de apresentação por URL entregues em B2/B3; upload, imagem de fundo e domínio próprio continuam pendentes.
- [ ] 7.3 Avaliações
- [ ] 7.4 SMS

### Onda 8: equipes, enquetes e automação (R14, R15)
- [ ] 8.1 Equipes e rodízio
- [ ] 8.2 Enquetes de datas
- [ ] 8.3 Pixels e analytics com consentimento
- [ ] 8.4 Webhooks, API e MCP de reservas
- [ ] 8.5 Importar do Calendly

## Cobertura

| Requisito | Onda |
|---|---|
| R1 | 1 |
| R2, R3 | 2 (receita e conversão completam na 6) |
| R4 | 2, 3 |
| R5, R6 | 3 |
| R7 | 4 |
| R8 | 4, 7 |
| R9 | 2, 5 |
| R10, R11 | 5 |
| R12 | 6 |
| R16 | 5, 6, 7, 8 |
| R17 | 2, 3 |
| R13 | 2, 7 |
| R14, R15 | 8 |

## Correções de uso — 2026-11-29
- [x] Confirmar inserção da reserva pelos IDs criados, sem depender da contagem de triggers do D1.
- [x] Permitir voltar ao mês atual no calendário público mesmo sem horários disponíveis nele.
- [x] Retornar à dashboard somente agendas Google selecionadas em Mostrar.
- [x] Substituir a caixa separada de WhatsApp por aviso junto ao campo opcional e envio afirmativo; manter compatibilidade dos códigos antigos.
- [x] Substituir credenciais sintéticas fixas dos testes Stripe por valores gerados em cada execução.
