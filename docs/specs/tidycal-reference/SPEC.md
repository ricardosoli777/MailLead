# Calendário do MailLead inspirado no TidyCal

**Estado:** reconciliação visual dos 44 arquivos históricos concluída em 2026-11-30; aceite ponta a ponta e capturas atuais adicionais ainda incompletos. Este documento orienta o backlog; não autoriza sozinho publicação de features.  
**Origem:** pedido de Rica, 2026-11-29.  
**Referência:** interface autenticada do TidyCal observada no navegador; páginas públicas e documentação pública.  
**Escopo:** funcionalidades de calendário, agendamento, integrações e operação. O sistema de vendas do TidyCal fica fora.  
**Decisão de design:** não reproduzir o sistema de temas do TidyCal. A página do MailLead deve ter estilo de landing page.

## Como ler este mapa

O mapa registra caminhos, rótulos e estados observados nas capturas de referência e no código atual. Campos que dependem de interação ou estado persistido ficam marcados para aceite posterior. Não registrar dados pessoais, clientes, tokens, e-mails, endereços privados ou valores comerciais vistos na conta de referência.

O inventário anterior está em `D:\Geral\Apps\MailLead-referencias\tidycal\INVENTARIO.md`, levantado em 2026-11-28. Há 44 arquivos PNG identificados por números de 01 a 59, com lacunas na numeração. Os prints podem conter dados pessoais e permanecem fora do repositório. A captura do painel inicial também foi exibida na conversa de 2026-11-29. O inventário anterior foi feito antes de várias ondas do MailLead; seus campos “Temos?” descrevem a comparação daquela data, não o estado atual. As rotas e campos foram revisitados visualmente e reconciliados item a item com o código em [CAPTURAS.md](CAPTURAS.md). A cobertura interativa (estados depois de salvar, reservar, cancelar/remarcar ou enviar) continua pendente.

## Estrutura observada do TidyCal

### Navegação principal

| Caminho | Área | Elementos e finalidade observados |
|---|---|---|
| `/dashboard` | Home | Métricas por período (reservas, receita, vendas de produto, visitas e conversão), marcos de ativação, progresso de configuração, link público e orientação para conectar calendário/vídeo. Não importar receita ou vendas para o MailLead por este spec. |
| `/dashboard/bookings` | Bookings | Busca, exportação CSV, filtro All/Upcoming/Past/Canceled/Invited, tabela/calendário, agendar para cliente e envio opcional de convite com validade. O formulário pede tipo, fuso, contato existente opcional, email e nome. |
| `/dashboard/bookings/calendar` | Calendar | Day/Week/Month/List; navegação anterior/próximo/Today; filtros de reservas, ocupados e horários livres; faixa de horas em torno da disponibilidade; mostrar dia completo; aviso/atalho de conectar calendário. |
| `/dashboard/booking-types` | Booking types | Busca, All/Active/Inactive, criar tipo, ativar/desativar, copiar/compartilhar link e menu de ações por tipo. |
| `/dashboard/availability` | Availability | Agendas nomeadas; edição e menu de ações; fuso; dias/intervalos semanais; períodos de folga e horas extraordinárias; indicação de quantos tipos usam cada agenda. |
| `/dashboard/contacts` | Clients > Contacts | Busca, exportar, importar e convidar; filtros de todos, inscritos, lista de espera, nunca agendou e convidados. Cadastro/edit inclui nome, email e telefone; SMS regional é recurso separado. |
| `/dashboard/subscriptions` | Clients > Subscriptions | Fora do escopo de vendas. Não replicar subscriptions, créditos ou painel financeiro por este spec. |
| `/dashboard/reviews` | Clients > Reviews | Link geral e por tipo para recolher avaliação; lista e filtro por tipo. Candidato funcional à onda de reputação, sem importar testemunhos existentes. |
| `/dashboard/booking-page` | Booking page | Link público, prévia de link, variações Classic e Website; título/descrição, tema, alternância de exibição de produtos (fora de escopo), personalização do preview (headline, cores e imagem). Para MailLead, substituir o modelo de temas por editor de landing page. |
| `/dashboard/provider-marketing-page` | Website editor | Editor visual por secções: hero, imagem, autoridade/estatísticas, tipos de reunião, depoimentos, FAQ, redes sociais, CTA; tema base, paleta, tipografia e prévia. É uma página de apresentação, não a tela simples de seleção de horário. O modelo serve como referência funcional; a linguagem visual será própria e estilo landing page. |
| `/dashboard/emails` | Emails | Emails automatizados antes/depois da reunião; atraso; assunto e mensagem com tags dinâmicas; assinatura do anfitrião. Subárea SMS existe, mas TidyCal limita a EUA/Canadá. |
| MailLead — construtor de formulários do Calendário | Requisito do produto | Criar formulários de agendamento pela seção Calendário, com recursos equivalentes ao construtor de formulários de Marketing e campos específicos de reserva. Listas e campanhas continuam compartilhadas; formulários e configurações de reserva ficam administrados em Calendário, sem misturar a navegação com captura de leads de Marketing. |
| `/dashboard/teams` | Teams | Página de produto/elegibilidade de plano; equipe, URL, descrição, cor/fundo, membros e inclusão de tipos individuais; menciona reuniões coletivas e rodízio. Acesso real condicionado ao plano observado. |

### Editor de tipo de agendamento

Abre em painel lateral em `/dashboard/booking-types`. Abas observadas: **Details, Availability, Payments, Questions, Emails, Advanced, Appearance**. A aba Payments e toda lógica de venda/checkout ficam fora deste spec; respeitar o escopo Stripe existente do MailLead conforme decisão do usuário.

| Aba | Campos/controles observados | Tradução funcional para MailLead |
|---|---|---|
| Details | Título; slug editável; duração predefinida 15/30/45/60 ou custom; localização e múltiplas localizações; individual/grupo; permitir convidados; descrição rich text (tamanho, ênfase, cor, fundo, link, listas, alinhamento e RTL). | MailLead tem campos básicos, grupo, convidados, opções de duração/local e descrição; a reconciliação campo a campo está em [CAPTURAS.md](CAPTURAS.md). Conferir extensão de rich text, capa e múltiplos locais contra `src/app/(calendar)/booking/booking-editor.tsx`. |
| Availability | Agenda salva ou horário custom; fuso; antecedência mínima com unidade; janela futura; frequência de início; intervalo entre reuniões; limite; ocultar parte dos horários para parecer ocupado. | MailLead tem agendas salvas/próprias, exceções, folgas, regras e intervalo. Comparação exata e gaps restantes estão em [CAPTURAS.md](CAPTURAS.md); melhorar explicação do impacto e prévia quando necessário. |
| Payments | Preço, moeda, plataforma, checkout, adicionais. | Não copiar checkout, pacotes, assinatura nem adicionais do TidyCal. Stripe avulso permanece no MailLead conforme decisão registrada em `docs/specs/calendario/requisitos.md`; auditar apenas a experiência de pagamento de uma reserva e a confirmação segura por webhook. |
| Questions | Liga/desliga; perguntas ordenáveis; texto; obrigatório; tipo de resposta e adicionar pergunta. | Captura 13 exibe esses controles. MailLead já tem campos ordenáveis, obrigatoriedade e diversos tipos de resposta; validar renderização pública e regras por campo no B1. |
| Emails | Lembretes predefinidos, edição de lembretes, personalização de emails e ligação ao construtor de emails automáticos. | Comparar com mensagens por evento, atraso, templates, variáveis, cancelamento e remarcação já existentes. |
| Advanced | Calendário destino; URL de redirect pós-reserva; mostrar/ocultar; avaliações; lista de espera; capa/diretório; aprovação, limite por email, aceitar sobre ocupado, regras e taxa de cancelamento. | Capturas 15–16 e [CAPTURAS.md](CAPTURAS.md) discriminam a correspondência: destino, aprovação, cancelamento e waitlist têm base; redirect, reviews e partes de aparência estão ausentes; taxa de cancelamento e diretório são fora do escopo. |
| Appearance | Link para editor visual da página do tipo. | Usar landing page responsiva com prévia; evitar replicar o catálogo de temas/paletas do TidyCal. |

#### Redirect de confirmação (página de obrigado)

**Sim, existe no TidyCal.** A documentação oficial localiza em `Booking types → editar tipo → Advanced → Notifications → Redirect to custom page after booking`. É um toggle por tipo e um campo de URL completa (`https://...`). Depois de confirmar a reserva, a confirmação TidyCal mostra “Booking confirmed!” por cerca de 2 segundos e encaminha para a URL externa. O recurso também se aplica a reservas pagas depois da confirmação do pagamento e a reservas remarcadas. Quando o agendamento está embedado, o redirecionamento abre a URL na janela principal, não dentro do iframe.

A URL aceita variáveis de template para nome/email do cliente, data/hora/fuso, link de reunião/remarcação, nome/descrição do tipo, anfitrião e perguntas/respostas (`{{contact.name}}`, `{{booking.starts_at}}`, `{{booking.meeting_url}}`, `{{answers.0}}` etc.). Valores são URL-encoded; não se deve enviar dados pessoais para terceiros sem decisão consciente do operador. É recurso de plano pago no TidyCal; o requisito do MailLead não deve copiar esse paywall.

**MailLead:** a captura 15 confirma visualmente o controle no editor avançado do TidyCal. Não encontrei campo correspondente no editor de tipos do MailLead. O Stripe atualmente usa retorno interno `/payment/stripe?result=success` ou `cancel`; pagamento só é considerado confirmado após webhook, então o retorno de navegador não deve ser usado como prova. Há email de agradecimento pós-reunião, função diferente de página pós-agendamento/pós-pagamento. Redirect externo pós-confirmação é um gap real para B6.

**Proposta para o MailLead:** campo opcional “URL após confirmação” em Configurações avançadas do tipo, com validação HTTPS e aviso de domínio externo; tela intermediária de sucesso interna como fallback. Executar redirect só depois da transição autoritativa para `confirmada` (reserva gratuita ou webhook Stripe confirmado), nunca no retorno do checkout, status pendente/recusado, convite ainda não aceito ou confirmação ainda não aprovada. Aplicar após remarcação somente se escolhido explicitamente. Para embed, navegar top-level com aviso claro antes da saída.

Template variables são extensão separada: começar sem variáveis privadas ou limitar a variáveis necessárias; permitir somente placeholders conhecidos, URL-encode cada valor e explicar que query strings podem aparecer em logs/histórico. Nunca incluir token secreto de gestão, segredo Stripe ou token de cancelamento/remarcação em URL de terceiro. Registrar conversões por integração consentida/webhook, não depender de query string para declarar pagamento.

### Disponibilidade

Tela base `/dashboard/availability`: cria agendas salvas, apresenta zona horária e grade semanal. A página pública deve consumir essas regras e aceitar exceções de datas. O tipo pode herdar uma agenda salva ou ter horas próprias; a UI avisa que mudanças numa agenda compartilhada afetam todos os tipos associados. A distinção entre regra compartilhada e exceção local deve ficar sempre explícita no MailLead.

**Não inspecionado ainda em detalhe:** campos de novo/editar agenda, seleção de múltiplos intervalos por dia, datas específicas, limites, buffers, férias e conflitos entre agendas. O MailLead já tem schedules, time off e horas extras; onda de comparação precisa capturar cada estado sem salvar.

### Página pública e ciclo do participante

Fluxo a documentar com capturas adicionais: landing page do anfitrião → escolha do tipo → calendário/horários no fuso → perguntas → confirmação → emails e links de gestão. TidyCal oferece link público do anfitrião e links por tipo, código de incorporação, convite por email e link de avaliação. O MailLead já oferece página pública, vista calendário/lista, perguntas, reserva, gestão por token, incorporação e formulário conectado ao Marketing.

**Regra de produto:** landing page de agendamento reúne apresentação, credenciais, benefícios, prova/depoimentos, perguntas frequentes, serviços/tipos e CTA. O calendário aparece como ação central e pode abrir diretamente a escolha de horário. Controles visuais devem permitir marca, cores, fontes, mídia e ordem de secções com preview responsivo e acessível. Não exigir escolher um tema pré-fabricado como ponto de partida.

### Calendários e integrações

| Caminho | Observação |
|---|---|
| `/integrations/calendars` | Adicionar Google, Microsoft 365, Apple, CalDAV ou feed ICS. Texto diferencia calendário primário (recebe a reserva) de calendários consultados (bloqueiam conflito). |
| CalDAV | Provider predefinido Custom; Fastmail, Nextcloud, Zoho, kSuite, mailbox.org; URL pública HTTPS, username, senha de aplicativo; servidor não pode ser alterado depois sem desconectar. |
| ICS | Campo de URL/feed. Somente leitura. |
| `/integrations/video-conferences` | Zoom, Google Meet via conta Google e Microsoft Teams; configuração é por tipo individual. |
| `/integrations/analytics` | Google Analytics, Google Tag Manager, TikTok Events API. Valores não configurados na conta observada. |
| `/integrations/advanced` | Zapier, SendFox, API keys, MCP para assistentes e webhooks assinados. Eventos citados: reserva criada/atualizada/cancelada, pagamento e contato; pagamentos são fora do escopo quando representam venda. |
| `/integrations/import` | Importador Calendly com escolha do que migrar; não altera fonte. Isso não substitui o importador de TidyCal solicitado por Rica. |

MailLead já possui conexões Google Calendar/Meet, Outlook/Teams, Zoom, CalDAV e ICS. O TidyCal inspira a distinção entre agenda de destino e agendas de conflito; no MailLead a seleção de agendas Google de exibição/bloqueio/destino já foi desenvolvida. Aceite real ponta a ponta permanece pendente para gravação de reserva e Meet.

### Seção Configurações (inventário explícito)

| Caminho/seção | Campos/controles observados | Escopo no MailLead |
|---|---|---|
| `/settings/profile` — Profile | Foto com limites de tipo/tamanho, nome, URL pública, email/conexão de login, salvar e exclusão da conta. Não persistir dados da conta de referência. | Adaptar perfil e slug público; exclusão da conta fica sob Settings geral, fora do fluxo de calendário. |
| `/settings/preferences` — Preferences | Fuso, formato 12/24h, moeda, idioma (traduz página pública e email, não o dashboard deles), tema visual Light/Dark/System, proteção anti-spam reCAPTCHA; salvamento automático. | Locale, fuso e preferência de aparência já existem parcialmente; comparar sincronização e escopo de cada preferência. |
| `/settings/trusted-devices` — Security | Alterar senha, passkeys, exigir validação de dispositivo, sessões/dispositivos confiáveis e remoção. | Segurança global: tratar como dependência transversal, fora de ondas calendar-only salvo requisito específico. |
| `/settings/plan` — Your plan | Plano e lista de capacidades conforme nível. | Não replicar paywall/comercialização do TidyCal. Features do MailLead são governadas pelo produto próprio. |
| `/settings/referrals` — Referrals | Link e métricas de referência. | Excluir, não é calendário. |
| `/settings/bookings` — Booking defaults | Taxa da plataforma, hold por falha de pagamento, lembretes ao anfitrião, verificação por email, bloqueados por email/domínio/telefone; algumas opções ligadas a checkout. | Excluir monetização; comparar verificação, lembretes e bloqueio contra requisitos atuais. Não copiar hold de pagamento do TidyCal. |
| `/integrations/video-conferences` — Integrations | Zoom, Google Meet e Teams; configuração de conta e seleção por booking type. | Já implementado no MailLead; falta aceite real. |
| `/integrations/payments` — Payments | Contas Stripe/PayPal. | Stripe avulso permanece no escopo do MailLead. Recursos de venda do TidyCal ficam fora; PayPal é possibilidade futura sem implementação autorizada. |
| `/dashboard/coupons` — Coupons | Código, desconto percentual/fixo/grátis, tipos aplicáveis, validade, limite de uso, ativo. | Excluir como venda. |
| `/settings/themes` — Themes | Temas salvos, paleta, criar/editar/excluir, ativar na página. | Rica considera esse sistema ruim. Não copiar; substituição por landing page editável e preview é decisão explícita. |
| `/settings/domains` — Custom domain | Hostname de subdomínio/root, passo de continuar e configurar domínio. | Capacidade de domínio próprio é candidata à onda de publicação de landing page; requer UX e validação DNS próprias. |

### Recursos laterais

- Reviews: links genéricos e por tipo, lista/filtro; possível onda de avaliações com moderação e consentimento próprio.
- Contatos: importação/exportação e lista de espera; MailLead mantém regra do dono de leads que se inscreveram espontaneamente, portanto não reproduzir convite/contato frio do TidyCal.
- Emails/SMS: lembretes automatizados antes/depois, editor, variáveis, horários e região SMS. MailLead possui email e WhatsApp em pontos do fluxo; SMS depende da escolha de provedor. Automatizar palavra SAIR ainda não implementado.
- API, webhooks e MCP: existem no TidyCal segundo a tela; MailLead mantém API/webhook/MCP de reservas no backlog. Avaliar autenticação, permissões por ação e idempotência.
- Importação Calendly: existe no TidyCal; MailLead tem Calendly em backlog. A prioridade e a cobertura de reservas/clientes/tipos precisam decisão depois do mapa.

## Auditoria do código MailLead — 2026-11-29

Estados: **Implementado** = há caminho funcional no código/tarefa concluída; **Implementado, aceite pendente** = código existe, mas falta conta real ou validação ponta a ponta; **Parcial** = há parte da experiência, com gaps explícitos; **Ausente** = não localizado no código atual; **Fora do escopo** = decisão explícita. O checklist `docs/specs/calendario/tarefas.md` é a fonte de status operacional. Uma caixa marcada naquela lista pode significar que a implementação foi entregue, não que todos os provedores foram aceitos em produção.

| Capacidade comparada | Estado atual | Evidência no MailLead / próximo gap |
|---|---|---|
| Início do Calendário | **Implementado, parcial** | `src/app/(calendar)/calendar/home/page.tsx`, `src/lib/booking/home-utils.ts`: resumo de reservas, tipos, link público e configuração. Visitas/conversão ainda não são medidas; receita não entra nesta referência. |
| Calendário interno e navegação | **Implementado** | `src/app/(calendar)/calendar/page.tsx`, `month-grid.tsx`, `calendar-list.tsx`; dia/semana/mês/lista e eventos. Correção de navegação para meses anteriores na página pública consta em `tarefas.md` como entregue em 29/11. |
| Tipos de agendamento | **Implementado, aceite visual pendente** | `src/app/(calendar)/booking/booking-editor.tsx` e componentes em `src/app/(calendar)/booking/`; detalhes, disponibilidade, perguntas, emails, avançado e aparência têm base. Usar capturas 10–16 para conferir campo por campo; não afirmar equivalência integral antes dessa reconciliação. |
| Agendas de disponibilidade, exceções e folgas | **Implementado, comparação pendente** | `src/lib/booking/hours.ts`, `availability.ts`, `rules.ts`; Onda 3 marcada concluída em `tarefas.md`. Comparar precedência e UX com prints 04, 11, 42 e 43. |
| Reservas, ações do anfitrião, cancelar/remarcar/excluir | **Implementado parcialmente, aceite pendente** | `src/app/(calendar)/calendar/bookings/page.tsx`, `src/app/api/booking/bookings/[id]/route.ts`, `src/lib/booking/bookings.ts`; cancelamento e exclusão de reserva cancelada sem pagamento ativo. Reserva paga e pagamento pendente preservam o histórico. |
| Reserva pública, perguntas, incorporação | **Implementado, aceite visual/fluxo pendente** | `src/app/book/[userId]/page.tsx`, `src/app/book/[userId]/[eventId]/page.tsx`, `src/lib/booking/intake.ts`, `embed-utils.ts`; ainda revisar perguntas e estados finais sem submeter dados reais. |
| Construtor de formulários em Calendário | **Implementado; biblioteca reutilizável** | `/calendar/forms` monta os mesmos campos do construtor compartilhado, com prévia local, CRUD, cobrança, confirmação, campanha por automação e URL de obrigado. Os tipos selecionam um formulário salvo; campos antigos podem ser copiados para a biblioteca. Rica decidiu ter a experiência própria dentro de Calendário, com recursos do construtor de Marketing e integração às mesmas listas/campanhas. Expandir esse editor sem deslocar a gestão de reservas para Marketing. |
| Landing page do anfitrião/tipos | **Implementado, aceite visual pendente** | Editor por seções em `/calendar/page-editor`, com rascunho, publicação e prévia (B2/B3). Uma página por usuário; faltam várias páginas, upload de imagem, domínio próprio e avaliações. Não copiar temas do TidyCal. |
| Página externa de obrigado após reserva/pagamento | **Ausente** | Editor de tipos não tem URL de redirecionamento pós-confirmação. `src/lib/booking/confirmation.ts` trata confirmação; `src/lib/booking/payments/fulfill.ts` confirma pagamento pelo webhook. Criar requisito próprio na Wave B; nunca confiar no retorno do navegador Stripe como confirmação. |
| Email de confirmação, lembretes e alterações | **Implementado, validar visualmente** | Nova área `src/app/(calendar)/calendar/emails/` para editar confirmação, lembrete, cancelamento, remarcação, pedido/recusa e acompanhamento por tipo, com variáveis, prévia e salvamento dedicado em `/api/booking/[eventId]/emails`. Usa os mecanismos próprios de templates de reserva (`confirmation-templates` e `booking_rules`); não usa campanhas de Marketing. |
| WhatsApp e consentimento | **Parcial** | Campo opcional; preencher o telefone registra a autorização conforme decisão da usuária. O aviso grande foi removido dos formulários públicos de captura e reserva, e o texto de evidência registra que a autorização ocorreu ao fornecer o número. Automação de lembrete/SAIR ainda não está pronta. |
| Contatos e ligação com Marketing | **Implementado, double opt-in opcional** | `src/lib/booking/marketing.ts`; inscrição originada no formulário da reserva usa a lista escolhida. A dupla confirmação para listas de Marketing vem desligada por padrão no editor de reserva e pode ser ativada por tipo. A verificação do email por código é controle separado (`verifyEmail`) e também inicia desligada. Importação/convidar contatos frios do TidyCal fica fora da regra de consentimento do MailLead. |
| Google Calendar e seleção de agendas | **Implementado; escrita/Meet com aceite real pendente** | `src/app/(calendar)/calendar/connections/`, `src/lib/booking/google-calendars.ts`, `google-sync.ts`, `google-calendar-settings.ts`; conexão e leitura real já verificadas, apenas agendas selecionadas aparecem na dashboard. Escrita de reserva e criação/atualização de Meet precisam validação real autorizada, como `tarefas.md` especifica. |
| Microsoft/Teams, Zoom, CalDAV e ICS | **Implementado; aceite de contas reais pendente** | `src/lib/booking/microsoft.ts`, `caldav.ts` e providers adjacentes; `tarefas.md` registra testes simulados e gaps de contas reais, múltiplas contas/destinos e CalDAV real. |
| Stripe por reserva | **Implementado; aceite ponta a ponta pendente** | Configuração, Checkout e webhook; `src/lib/booking/payments/fulfill.ts`. Manter Stripe avulso no escopo. PayPal é possibilidade futura sem autorização de implementação; Hotmart/Ticto foram cancelados. |
| Preferências e configurações do calendário | **Parcial** | Preferências de fuso/idioma/tema existem em partes da aplicação; ainda mapear caminhos globais versus por tipo. Onda C2 cobre a consolidação. Ver `docs/specs/calendario/design.md` e a tabela Settings deste inventário. |
| Reviews, domínio próprio, analytics/pixels | **Backlog** | Onda 7/8 em `tarefas.md`; domínio requer decisão/infra adicional. Pixels só após consentimento. |
| Equipes/rodízio, enquetes, API/webhooks/MCP, importador | **Backlog** | Onda 8 em `tarefas.md`. Vários anfitriões numa reserva já existem, mas não equivalem a equipes com distribuição. TidyCal tem tela de importação Calendly; o formato de exportação TidyCal para importar no MailLead ainda não foi mapeado. |
| Storefront, produtos, cupons, assinaturas e vendas TidyCal | **Fora do escopo** | Decisão de Rica: vendas próprias são cobradas nas plataformas Hotmart/Ticto; no MailLead basta Stripe para pagamento avulso do agendamento. Não transformar em onda de vendas do TidyCal. |

### Inventário legado versus comparação atual

`D:\Geral\Apps\MailLead-referencias\tidycal\INVENTARIO.md` e os 44 PNGs numerados 01–59 são a linha de base de 28/11. A reconciliação campo a campo de todos os 44 arquivos está em [CAPTURAS.md](CAPTURAS.md). As diferenças mais expressivas desde aquela linha de base são: agendas externas e seleção Google avançaram; reservas, disponibilidade, perguntas, mensagens, gestão por link, integração com Marketing e Stripe avulso foram construídos; a navegação do calendário público e a seleção de agendas Google foram corrigidas em 29/11. A matriz de auditoria registra o estado presente e os gaps restantes. A Wave A segue aberta para aceite de estados interativos e capturas atuais sanitizadas adicionais.

## Comparação preliminar com MailLead

### Já construído no MailLead

- Tipos de reunião com busca, status, editor em abas, durações, grupo, convidados, locais, perguntas e incorporação.
- Agendas de disponibilidade, regras, datas especiais, horas extras/folgas, reservas, aprovação, lista de espera, cancelamento e remarcação, ausência e exportação.
- Dashboard/calendário interno com mês/semana/dia/lista, eventos locais e externos; páginas públicas e gestão por link.
- Google Calendar/Meet, Microsoft/Teams, Zoom, CalDAV e ICS. Google exibe só agendas selecionadas e já foi lido com conta real. Escrita de reserva Google/Meet segue sem aceite real.
- Emails da reserva e integração com Marketing; suporte com guias de integração.
- Stripe avulso por cartão BRL/USD/EUR implementado; sem teste ponta a ponta com conta real.
- Correção recente de falsa indisponibilidade D1 e navegação mês anterior na grade pública.

### Diferenças/ausências preliminares

1. TidyCal separa Home, calendário operacional, booking types, availability, booking page, email e settings. MailLead reúne a experiência sob Calendário com menus próprios; avaliar se uma home de setup/saúde de integração reduz a sensação de “só conectado”. Não copiar dashboard de receita.
2. Landing page TidyCal tem editor de secções: hero, imagem, credenciais, estatísticas, booking types, depoimentos, FAQ, CTA, redes sociais. MailLead tem página pública de tipos e calendário, mas não esse editor visual completo. É a maior diferença de apresentação e decisão explícita de design.
3. Página de agendamento usa localização de reservas e status mais claros por etapa; comparar a tela de reservas MailLead e aprimorar filtros, empty states, ação por linha e auditoria sem acrescentar a parte de venda.
4. Preferências globais de idioma, fuso e formato de hora ficam consolidadas em Settings. Verificar se MailLead oferece o mesmo caminho e se preferências globais versus por tipo são claras.
5. API, webhooks e MCP aparecem como integrações de primeira classe; item já consta na onda 8 do MailLead.
6. Avaliações e importador estão em superfícies claras. Avaliações constam no backlog; migrador Calendly está planejado. O inventário antigo mapeia a tela de importação Calendly do TidyCal, mas não o formato de exportação TidyCal para importar no MailLead.
7. TidyCal usa mensagens e convites para crescer contatos. MailLead não deve importar estratégia de convite ativo: respeitar inscrição voluntária e consentimento.
8. Redirecionamento externo configurável depois da confirmação é uma capacidade distinta do email de agradecimento; TidyCal a aplica também após pagamento confirmado, mas MailLead hoje tem somente retorno interno de checkout e email pós-reunião.

## Backlog spec-driven e waves propostas

Manter as ondas atuais em `docs/specs/calendario/tarefas.md`; este mapa altera prioridades/detalhes e só será consolidado no checklist principal depois da resposta de Rica ao escopo financeiro e da segunda passagem visual. Cada tarefa referencia requisito, critério de aceite, implementação mínima e loop de validação.

### Wave A — auditoria de equivalência, sem feature nova

**Progresso em 2026-11-30:** A1 e A4 concluídas após revisar visualmente os 44 PNGs e discriminar limites de plano na matriz. A2 continua aberta para fluxos interativos; A3 continua aberta porque apenas a captura sanitizada do calendário foi salva. Tentativas de capturar outras telas no browser expiraram; uma captura bruta do editor que poderia expor slug/identificador foi descartada. Nenhuma alteração foi salva na conta durante essa inspeção.

**Decisões de Rica em 2026-11-30:** exclusão fica disponível para reservas canceladas; pagamentos pendentes ou já pagos mantêm histórico. A dupla confirmação de email para inserir clientes de reservas em listas do Marketing começa desligada por tipo e pode ser ativada; verificação do email por código é um controle separado e também começa desligada. Formulários do Calendário terão editor e navegação próprios, com paridade de recursos com Marketing e compartilhamento de listas/campanhas. Informar WhatsApp vale como autorização e não deve exibir o aviso grande nos formulários. Em 2026-11-30, Rica também pediu o calendário adaptável à altura útil de PC/celular, sem rolagem da página inteira, sobretudo no desktop.

- [x] A1 Reconciliar visualmente os 44 arquivos PNG do inventário legado, campo a campo, com a cobertura atual do MailLead e caminhos de código. Registro completo: [CAPTURAS.md](CAPTURAS.md); status resumido em “Auditoria do código”.
- [ ] A2 Completar telas ainda não inspecionadas: formulário público inteiro, pergunta condicional, editor de horário/folga, detalhe de reserva e ações, diálogos de conexão, editor de lembrete, confirmação e cancelamento.
- [ ] A3 Completar capturas sanitizadas atuais (sem nomes, emails, domínios privados, valores, contatos e identificadores) da navegação e telas chave, com legenda, rota sem query pessoal e data. Uma captura segura do calendário está em `evidence/maillead-calendar-oct-2026.jpg`; a matriz em [CAPTURAS.md](CAPTURAS.md) documenta por que o screenshot bruto das demais telas foi descartado e o que falta capturar.
- [x] A4 Registrar limite/plano observado por feature em coluna própria em [CAPTURAS.md](CAPTURAS.md); não converter “locked” em requisito funcional do MailLead.

**Loop A:** capturar estado → registrar rótulos/contrato → comparar com rota/componente MailLead → revisar screenshot → fechar gap com evidência. Se uma ação salvar, enviar, autorizar, convidar ou criar objeto, não executar nesta auditoria.

### Wave B — reservas e apresentação (prioridade)

- [ ] B1 Completar aceite ponta a ponta do fluxo de reserva já implementado: disponibilidade, perguntas, email transacional, fuso, bloqueio concorrente, cancelamento/remarcação e Google/Meet, com ambiente/conta de teste autorizado.
- [x] B2 Melhorar landing page de agendamento como editor de secções, preservando o calendário como CTA e deixando cada tipo compartilhável sozinho ou via página.
- [x] B3 Criar preview responsivo desktop/tablet/mobile e acessibilidade; editar conteúdo sem exigir tema-base; publicar somente após ação explícita.
- [ ] B4 Avaliar reviews e prova social: coleta, publicação moderada, respostas/solicitação sem compartilhar booking/contact data automaticamente.
- [ ] B5 Reservas: busca, estados, ações, detalhes, filtros, exportação e empty states alinhados às tarefas de anfitrião sem receita/produtos. Excluir permanentemente reserva somente depois de cancelada; pagamentos pendentes ou pagos preservam o histórico. **Publicado em 2026-11-30 (`d5a7ed70`):** aba Todas, filtros por tipo e período, local e duração, telas vazias por aba, confirmação antes de bloquear e CSV só do que está na tela. Falta o aceite visual no navegador (desktop, celular, claro e escuro).
- [ ] B6 Página externa de obrigado por tipo, opcional; só encaminhar depois da confirmação verdadeira de reserva/pagamento, com retorno interno seguro e regras explícitas para remarcação e iframe. **Construído em 2026-11-30:** página de obrigado por formulário (B7), só após confirmação; paga que aguarda aprovação não encaminha; no iframe há botão Continuar que abre na janela inteira; remarcação e cancelamento não encaminham. Falta aceite com reserva real.
- [x] B7 Criar construtor de formulários próprio em Calendário com paridade funcional com os formulários de Marketing e campos de reserva; compartilhar contatos, listas, segmentação e campanhas pelo mecanismo comum, mantendo edição e navegação no Calendário.
- [x] B8 Criar construtor próprio de emails operacionais do Calendário para confirmação, lembretes, cancelamento, remarcação e acompanhamento, com variáveis, prévia e editor por tipo de agendamento. Mensagens transacionais continuam separadas das campanhas promocionais.
- [x] B9 Ajustar a grade do calendário à altura útil da janela e às telas menores: semana/dia redimensionam a escala horária, mês ocupa a altura disponível e listas mantêm rolagem interna.

**Loop B:** definir critério a partir do mapa → wireframe aprovado no app → implementação → testes de fluxo e locale → preview visual em desktop/móvel/tema claro/escuro → aceite do usuário na landing page → deploy → conferir em produção.

### Wave C — disponibilidade, settings e integrações

- [ ] C1 Comparar tela de agendas salvas, overrides/datas especiais, horas extras/time off, fuso e regra compartilhada; fechar inconsistências de unidade/precedência. **Construído em 2026-11-30:** tipo com horários diferentes deixa de seguir a agenda salva; comparação não depende da ordem; mostra quantos tipos usam e confirma antes de atualizar; explica folga > data específica > semanal e o fuso. Falta aceite visual.
- [ ] C2 Consolidar configurações do calendário: perfil/slug, fuso/formato hora/idioma, booking defaults não financeiros e conexões; links da origem sempre explicam se é configuração global ou do tipo. **Construído em 2026-11-30:** Calendário > Configurações com endereço público (antes sem tela), folgas e atalhos marcados como global ou por tipo. Falta aceite visual.
- [ ] C3 Concluir validação real autorizada Google Calendar/Meet e depois Microsoft/Teams, Zoom e CalDAV; documentar limites e recuperação no Support balloon.
- [ ] C4 Ampliar integração para múltiplas contas e destinos por tipo/reserva, agendas compartilhadas e conflito de recorrência somente após decisão e aceite de segurança.
- [ ] C5 Domínio próprio da landing page com instrução DNS verificável, validação TLS, remoção/reconexão e prevenção de colisão. Campo não salva domínio como apontado antes da verificação. **Dispensado em 2026-11-30**: o projeto é de código aberto e cada instalação usa o próprio domínio.

**Loop C:** validar matriz de cenários por provedor → teste com conta sandbox/real autorizada → logs sem tokens → desconectar/reconectar → verificar reserva/remoção → instrução no suporte → deploy e confirmação.

### Wave D — automação e migração

- [ ] D1 API, webhooks e MCP para consultar disponibilidade e operar reservas com permissões granulares, tokens revogáveis, assinatura, retry e idempotência. **Construído em 2026-11-30** ([contrato](../../booking-api.md)): webhooks `booking.*` pela fila, API de leitura e cancelamento com permissões separadas, ferramentas MCP só de leitura. Criar ou remarcar reserva por API ficou de fora (dispararia e-mail a endereço não verificado). Falta aceite com chave e endpoint reais.
- [ ] D2 Analytics/pixels somente com escolha de consentimento e opção de revogar; não carregar trackers antes da escolha aplicável. **Construído em 2026-11-30**: GA4 e Meta Pixel por ID em Calendário > Configurações; carregam só após aceite, com revogação; fora do embed, da página de gestão, de convites e de navegador logado. Google Tag Manager e TikTok não foram feitos. Falta aceite com IDs reais.
- [ ] D3 Lembretes SMS se Rica escolher provedor e regiões; confirmar custo e consentimento antes de conectar. WhatsApp permanece no escopo já existente; implementar automação SAIR com bloqueio persistente antes de anunciar. **Decidido e construído em 2026-11-30**: SMS por Twilio ou Zernio, cada dono com a própria conta; um lembrete por reserva só com caixa marcada, link para parar, teto diário e países permitidos. No Brasil a resposta por SMS não é confiável, por isso o descadastro é por link. Falta aceite com conta real.
- [ ] D4 Equipes e rodízio, caso Rica confirme que vários anfitriões e regra de distribuição são necessários além de vários hosts por reserva já implementados. Em 2026-11-30 Rica pediu equipes. **Rodízio construído em 2026-11-30** (`rotate` nas opções do tipo; quem recebeu fica em `booking_rules`). Reunião de todos juntos continua sendo o padrão. Falta aceite com duas contas reais.
- [ ] D5 Enquetes de horário e importador Calendly; para TidyCal como fonte, mapear formatos exportáveis/API, campos, relações e duplicidade antes de definir migrador. Não migrar dado real sem fonte e aprovação selecionadas. **Enquete construída em 2026-11-30** (`/calendar/polls`, link público `/poll/<id>`, guardada em `booking_rules`, só nome do votante, escolher cria evento sem enviar e-mail). Falta aceite. O importador Calendly não foi feito. Em 2026-11-30 Rica decidiu **não fazer o importador Calendly**.

**Loop D:** contrato primeiro → leitura-only preview da mudança → escolha dos dados → ensaio idempotente → executar sob aprovação → reconciliar origem/destino → relatório de campos não suportados.

### Itens fora de escopo explícitos

- Storefront/produtos, vendas do dashboard, planos/upsell/referral como funil comercial, coupons, add-ons, pacotes de sessão, créditos, assinaturas e pagamentos do TidyCal.
- Importar listas ou convidar leads que não se inscreveram por vontade própria.
- Replicar literalmente o sistema de temas do TidyCal.

Stripe avulso permanece no escopo: decisão registrada em `docs/specs/calendario/requisitos.md` e `design.md`. Esta referência exclui o sistema de vendas do TidyCal, Hotmart, Ticto, PayPal sem autorização, cupons e produtos/pacotes/assinaturas.

## Perguntas e pendências

- Aceitar os estados interativos ainda não vistos (salvar, reserva, cancelamento/remarcação e notificações) com ambiente adequado; o inventário está reconciliado visualmente, mas a evidência de produto atual segura ainda cobre só o calendário vazio.
- A sessão autenticada permitiu leitura de telas, sem alterações em TidyCal. A prova visual atual e o aceite ponta a ponta MailLead continuam pendentes.
- Mapear em segunda etapa a página pública e todos os campos/questions sem transmitir ou submeter dados.
- Completar a comparação linha a linha dos campos do editor usando as capturas legadas; a matriz de status já aponta os principais componentes e arquivos atuais.

## Fontes

- Interface autenticada TidyCal, sessão de navegador em 2026-11-29; rotas listadas nas tabelas.
- https://tidycal.com/ — descrição pública do produto e principais recursos, consultada 2026-11-29.
- https://tidycal.com/mcp-docs — linked from Automations & API; conferir detalhes ao implementar.
- https://help.tidycal.com/article/770-how-to-redirect-clients-to-a-custom-url-after-booking — confirmação, redirect externo, aplicabilidade pós-pagamento/remarcação, embed e variáveis.
- https://help.tidycal.com/article/686-booking-type — local do redirect em Advanced → Notifications.
- MailLead: `docs/specs/calendario/{requisitos,design,tarefas}.md` e `src/app/(calendar)/`, `src/app/book/`, `src/lib/booking/`.

## Correção de escopo ? 2026-11-30

Rica esclareceu que pediu construtor de formulários, não de emails. A entrega anterior B8 foi uma interpretação equivocada. O editor de emails existente não representa a entrega solicitada; a biblioteca de formulários abaixo substitui a tela inicial que apenas editava perguntas por agendamento.

## Formulários reutilizáveis do Calendário ? decisão de Rica, 2026-11-30

Esta decisão substitui a entrega que apenas editava campos vinculados diretamente a cada agendamento. Implementação em 2026-11-30: biblioteca independente em `/calendar/forms`, com seleção por tipo de reunião.

- [x] Biblioteca própria de formulários: criar, listar, visualizar, editar e excluir na mesma seção do Calendário. Formulários independentes e reutilizáveis em vários tipos de reunião.
- [x] Tipos de reunião selecionam formulário, lista e campanha/automação opcional. Não exigir procurar o formulário em outra seção.
- [x] Formulário oferece cobrança opcional com Stripe existente; configuração de valor/moeda e validação da integração. Nunca considerar pagamento confirmado apenas pelo retorno do navegador.
- [x] Pós-envio: somente email de confirmação ou confirmação seguida da campanha escolhida. Cobrança aguarda confirmação do pagamento antes de iniciar o fluxo de reserva confirmada. Evitar duplicidade em reenvios/webhooks.
- [x] Página de obrigado: URL externa configurável no formulário, compatível com confirmação e campanha; em reservas pagas só mostrar após confirmação do pagamento. Sem URL, usar confirmação padrão do app.
- [x] Dupla confirmação desativada por padrão, ativada somente quando escolhido.
- [x] Excluir formulário não exclui reuniões nem reservas; tratar vínculos existentes explicitamente.

Loop de entrega: persistência e migração dos campos atuais; biblioteca e seleção no tipo de reunião; cobrança/retorno; confirmação/campanha; página de obrigado; conferência da jornada completa. Não marcar como concluído com apenas rótulos ou cards.

### Evidências de implementação e limites

- Persistência: linhas `library-form:`, `library-link:` e outbox `form-campaign:` na tabela JSON `booking_rules` existente e coberta pelo backup. Nenhuma alteração de schema ou migração de tabela necessária; Drizzle mantém suporte aos três dialetos.
- Tipos e formulários anteriores conservam seus campos. Copiar campos de uma reunião existente cria uma nova definição; vincular é uma decisão explícita na reunião.
- Excluir formulário vinculado retorna conflito e instrui trocar a seleção das reuniões. Nenhuma reserva é removida.
- Confirmação usa o remetente transacional do anfitrião. Campanha significa automação ativa da lista selecionada; filas respeitam consentimento, bloqueio, descadastro e uma passagem por contato/fluxo. Uma fila aguarda elegibilidade por até 30 dias e é processada no ciclo de cinco minutos. Outras automações da lista conservam gatilhos independentes.
- Retorno de pagamento usa session_id apenas como identificação e consulta o status validado pelo webhook no servidor; nunca transforma result=success em prova de pagamento. Valor/moeda do checkout continuam registrados na cobrança original.
- Prévia de campos é interativa e não envia nem cobra. O link público completo é o da reunião vinculada, acessível pelo card na mesma seção.
- 85 testes direcionados passaram: biblioteca/API, reutilização, isolamento, campanhas, confirmação, reservas e pagamentos. Lint/typecheck dos arquivos modificados sem erros; aviso preexistente de imagem na página pública.


## Entrega B2/B3 ? editor da landing page, 2026-11-30

- Rota interna: `/calendar/page-editor`, menu Página de agendamento. API autenticada: `/api/booking/page`. Prévia isolada: `/booking-preview`, que recebe somente mensagens do pai da mesma origem e não lê rascunhos públicos.
- Seções de apresentação, texto, benefícios, FAQ e agendamentos. Adição, remoção, ocultação e reordenação; apresentação fica no início e agendamentos permanecem presentes. O CTA principal leva à escolha de reunião e, dela, ao calendário existente.
- Aparência clara/escura, cor com rótulo de contraste calculado, texto do CTA e imagem https opcional com descrição acessível obrigatória. Sem catálogo de temas, HTML ou scripts arbitrários.
- Prévia responsiva nas larguras 1120, 768 e 390px, usando iframe e o mesmo renderer da página pública. FAQ usa details/summary, títulos semânticos e link de pular para agendamentos. Imagens usam texto alternativo.
- Rascunho e publicação ficam separados em `landing-draft:` e `landing-published:` na tabela `booking_rules`, já coberta pelos backups dos três dialetos. Salvamento tem controle de revisão/CAS para evitar sobrescrita entre abas. Não houve alteração de schema.
- A API pública só retorna a versão publicada. Salvar rascunho não publica; Publicar página exige rascunho salvo e revisão atual. Retirar do ar volta à lista padrão sem apagar rascunho, reuniões ou reservas.
- Tipos individuais conservam seus links; a landing lista apenas reuniões ativas e públicas da conta. Selecionar reunião privada, removida, desativada ou de outra conta impede a publicação.
- Limites desta entrega: uma landing por usuário, imagens por URL (sem upload), sem domínio próprio e sem avaliações. Múltiplas páginas e demais itens B4/C5 continuam pendentes. O aceite real de reservas/Stripe/Google em B1 não foi declarado concluído.
- Seis testes novos cobrem isolamento rascunho/publicação, concorrência de abas, validação de seções/URLs, contraste, escaping/FAQ/links e autorização de publicação. Suporte do app atualizado com rascunho, prévia, publicar, retirar do ar e limites.
