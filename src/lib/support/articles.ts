/**
 * The Support balloon's answers: where each thing is and how to do it, with the labels the screens show.
 * Keep in step with the menus. A new screen or feature needs its article here.
 */
import type { SupportArticle } from "./types";

/** "Apps" is the grid button at the top right. */
const APPS = "Clique no botão de apps (pontos, no canto superior direito)";
const ACCOUNT = "Abra Configurações (no menu da sua conta, no canto superior direito)";
const ADMIN = "Abra Administração (no menu da sua conta, no canto superior direito)";

const mail = (id: string, title: string, keywords: string, steps: string[], href = "/inbox"): SupportArticle => ({ id, area: "E-mail", title, keywords, steps, href });
const calendar = (id: string, title: string, keywords: string, steps: string[], href = "/calendar"): SupportArticle => ({ id, area: "Calendário", title, keywords, steps, href });
const marketing = (id: string, title: string, keywords: string, steps: string[], href: string): SupportArticle => ({ id, area: "Marketing", title, keywords, steps, href, audience: "primary" });
const settings = (id: string, title: string, keywords: string, steps: string[], href: string): SupportArticle => ({ id, area: "Configurações", title, keywords, steps, href });
const admin = (id: string, title: string, keywords: string, steps: string[], href: string, audience: SupportArticle["audience"] = "primary"): SupportArticle => ({ id, area: "Administração", title, keywords, steps, href, audience });

export const SUPPORT_ARTICLES: SupportArticle[] = [
	// E-mail
	mail("inbox", "Onde ficam meus e-mails recebidos?", "entrada caixa de entrada inbox recebidos ler", ["No menu da esquerda, clique em Entrada.", "Para trocar de caixa, use o seletor de caixa no topo."]),
	mail("compose", "Como escrevo um e-mail?", "escrever novo enviar mensagem compor redigir cc cco anexo anexar arquivo botão cta", ["Clique em Escrever, no alto do menu da esquerda (no celular, no botão flutuante).", "Preencha destinatário, assunto e texto. Cc e Cco ficam ao lado do campo Para.", "Use o clipe para anexar, ou arraste o arquivo para a mensagem.", "Clique em Enviar."], "/compose"),
	mail("schedule", "Como agendo o envio de um e-mail?", "agendar programar enviar depois horario envio agendados", ["Escreva o e-mail e escolha a opção de agendar ao lado de Enviar.", "Os agendados ficam em Agendados, no menu da esquerda."], "/scheduled"),
	mail("undo-send", "Dá para desfazer um envio?", "desfazer cancelar envio errado arrepender", ["Logo após enviar, clique em Desfazer no aviso que aparece.", "O tempo (0 a 30 segundos) fica em Configurações > Entrada > Desfazer envio."], "/settings/inbox"),
	mail("track-opens", "Como sei se abriram meu e-mail?", "confirmacao de leitura abriu aberto rastreio rastrear olho visualizado", ["Ao escrever, ligue o ícone de olho antes de enviar.", "Para deixar sempre ligado: Configurações > Entrada > Confirmações de leitura.", "É uma estimativa: Apple e Gmail podem marcar aberturas automáticas."], "/settings/inbox"),
	mail("follow-up", "Como lembro de cobrar uma resposta?", "lembrete follow up sem resposta cobrar sino", ["Ao escrever, clique no sino e escolha em quantos dias.", "Se ninguém responder, o lembrete aparece no topo da Entrada."]),
	mail("drafts", "Onde ficam os rascunhos?", "rascunho rascunhos salvo nao enviado", ["No menu da esquerda, clique em Rascunhos."], "/drafts"),
	mail("sent", "Onde ficam os e-mails enviados?", "enviados saida mandei", ["No menu da esquerda, clique em Enviados."], "/sent"),
	mail("starred", "Como marco um e-mail como importante?", "estrela favorito importante marcar destacar", ["Clique na estrela ao lado do e-mail.", "Eles ficam em Com estrela, no menu da esquerda."], "/starred"),
	mail("snooze", "Como adio um e-mail para depois?", "adiar soneca snooze depois mais tarde adiados", ["No e-mail, escolha adiar e o horário.", "Ele fica em Adiados e volta para a Entrada na hora marcada."], "/snoozed"),
	mail("archive", "Onde ficam os arquivados?", "arquivar arquivados guardar sumiu", ["Use o botão de arquivar no e-mail.", "Os arquivados ficam em Arquivados, no menu da esquerda (se não aparecer, clique em Mais...)."], "/archived"),
	mail("trash", "Como recupero um e-mail apagado?", "lixeira apagado excluido deletado recuperar restaurar", ["Abra Lixeira no menu da esquerda (se não aparecer, clique em Mais...).", "Abra o e-mail e mova de volta para a Entrada.", "O prazo da lixeira fica em Configurações > Entrada."], "/trash"),
	mail("spam", "Meu e-mail caiu no spam. O que faço?", "spam lixo eletronico nao e spam bloquear remetente filtro", ["Abra Spam no menu da esquerda e marque como não é spam.", "O rigor do seu filtro fica em Configurações > Entrada."], "/spam"),
	mail("folders", "Como crio uma pasta?", "pasta pastas criar organizar etiqueta marcador", ["No menu da esquerda, vá até Pastas.", "Clique em Criar pasta, dê um nome e escolha a cor."]),
	mail("search", "Como encontro um e-mail antigo?", "buscar pesquisar procurar achar encontrar filtro busca", ["Use o campo de busca no topo.", "Dá para filtrar por remetente (from:), assunto (subject:), anexo (has:attachment) e datas."]),
	mail("promotions", "O que é a aba Promoções?", "promocoes propaganda newsletter separar ofertas", ["Ela separa propagandas da Entrada.", "Ligue em Configurações > Entrada > Promoções."], "/promotions"),
	mail("subscriptions", "Como cancelo uma newsletter?", "assinaturas descadastrar cancelar inscricao newsletter propaganda parar de receber", ["Abra Assinaturas no menu da esquerda (se não aparecer, clique em Mais...).", "Clique em cancelar na assinatura desejada."], "/subscriptions"),
	mail("rules", "Como crio regras para organizar os e-mails?", "regra regras automatico mover filtro encaminhar pasta automaticamente", [ACCOUNT, "Clique em Regras e roteamento.", "Crie a regra: quando chegar (condição), fazer (mover, spam, lixeira)."], "/settings/rules"),
	{ id: "contacts", area: "Contatos", title: "Onde ficam meus contatos?", keywords: "contatos contacts agenda endereco pessoas adicionar contato telefone google csv importar", steps: [APPS + " e escolha Contacts (Contatos).", "Ali você adiciona, edita e busca contatos.", "Os contatos de marketing são outros: ficam em Marketing > Contatos."], href: "/contacts" },
	{ id: "drive", area: "Drive", title: "Onde ficam meus arquivos (Drive)?", keywords: "drive arquivos upload enviar arquivo pasta compartilhar link anexos armazenamento", steps: [APPS + " e escolha Drive.", "Clique em Novo para enviar arquivo ou criar pasta.", "Para compartilhar, use a opção de compartilhar no arquivo.", "Os anexos dos e-mails aparecem em Anexos, no menu do Drive."], href: "/drive" },

	// Calendário
	calendar("calendar", "Onde fica o calendário?", "calendario agenda compromissos reunioes ver mes semana dia", [APPS + " e escolha Calendário."]),
	calendar("event-new", "Como crio um compromisso?", "criar evento compromisso novo reuniao marcar lembrete aviso repetir", [APPS + " e escolha Calendário.", "Clique em Novo evento ou direto no horário da grade.", "No editor dá para repetir e escolher o aviso antes do início."]),
	calendar("calendar-home", "Onde vejo o resumo dos agendamentos?", "inicio painel resumo proximas reunioes quantos agendamentos", ["Entre no Calendário.", "No menu da esquerda, clique em Início."], "/calendar/home"),
	calendar("booking-new", "Como crio um link para as pessoas agendarem comigo?", "tipo de reuniao agendamento link marcar horario criar calendario de agendamento novo consulta", ["Entre no Calendário e clique em Tipos de reunião.", "Clique em Novo tipo de reunião.", "Preencha nome, duração e local; em Disponibilidade, os dias e horários.", "Salve e deixe o tipo ligado (ativo)."], "/booking"),
	calendar("booking-link", "Onde pego meu link de agendamento?", "link compartilhar divulgar minha pagina publica endereco agendar copiar", ["No Calendário, o menu da esquerda tem Minha página, com botão de copiar o link.", "Em Tipos de reunião, cada cartão tem o link e Compartilhar só daquele tipo."], "/booking"),
	calendar("booking-form", "Como pergunto telefone, CPF ou outras informações ao agendar?", "formulario perguntas campos agendamento telefone whatsapp ddd cpf cnpj endereco sala bloco numero nome completo construtor", ["Em Tipos de reunião, abra o tipo.", "Clique na aba Formulário.", "Use os campos prontos ou adicione por tipo; marque obrigatórios e ordene.", "Salve. As respostas aparecem na reunião e no contato do Marketing."], "/booking"),
	calendar("booking-availability", "Como mudo meus horários disponíveis?", "disponibilidade horarios dias de atendimento mudar horario antecedencia intervalo descanso limite por dia", ["Em Tipos de reunião, abra o tipo.", "Aba Disponibilidade: dias, faixas de horário, antecedência mínima, descanso entre reuniões e limite por dia.", "Salve."], "/booking"),
	calendar("time-off", "Como marco folga ou férias?", "folga ferias feriado nao atender bloquear dia viagem", ["Em Tipos de reunião, abra qualquer tipo.", "Aba Disponibilidade, quadro de folgas: informe de quando até quando.", "A folga vale para todos os seus tipos de reunião."], "/booking"),
	calendar("booking-confirmation", "Como mudo o e-mail de confirmação da reunião?", "confirmacao e-mail da reuniao texto mensagem enviado ao cliente assunto", ["Em Tipos de reunião, abra o tipo.", "Aba E-mails: escreva assunto e mensagem. Em branco, vai o texto padrão."], "/booking"),
	calendar("booking-marketing", "Como quem agenda entra na minha lista de marketing?", "lista marketing agendamento lead conectar etiqueta dupla confirmacao", ["Em Tipos de reunião, abra o tipo.", "Na aba Detalhes, no quadro de Marketing, escolha a lista (ou crie), etiquetas e o aviso.", "Salve."], "/booking"),
	calendar("booking-embed", "Como coloco o agendamento no meu site?", "incorporar iframe site pagina de vendas codigo embed colar", ["Em Tipos de reunião, abra a opção Colocar no meu site.", "Copie o código e cole na sua página."], "/booking"),
	calendar("booking-off", "Como desligo um tipo de reunião?", "desativar desligar pausar excluir apagar tipo de reuniao parar agendamentos duplicar", ["Em Tipos de reunião, use o interruptor do cartão para desligar.", "Duplicar e apagar ficam no menu do cartão ou em Mais, dentro do tipo."], "/booking"),

	// Marketing
	marketing("marketing", "Onde fica o Marketing?", "marketing mailmarketing email marketing disparo funil campanha onde", [APPS + " e escolha Marketing.", "No menu da esquerda ficam Funis, Campanhas, Modelos, Contatos, Nova lista, Captura, Confirmação, Envio, WhatsApp e avisos, IA, Backup e Ajuda."], "/marketing"),
	marketing("mk-list", "Como crio uma lista de contatos?", "lista nova criar segmento publico importar csv planilha", ["Marketing > Nova lista.", "Dê um nome. O formulário de captura dela é criado junto.", "Para importar quem já aceitou receber: CSV com a coluna email."], "/marketing/listas"),
	marketing("mk-contacts", "Onde vejo meus leads?", "leads contatos inscritos cadastrados exportar etiqueta descadastrar respostas do formulario", ["Marketing > Contatos.", "Abra um contato para ver listas, etiquetas, respostas e aceite."], "/marketing/contatos"),
	marketing("mk-form", "Como crio um formulário de captura?", "formulario captura pagina de vendas codigo colar leads campos cpf telefone whatsapp webhook api chave", ["Marketing > Captura.", "Em um formulário, clique em Ajustar e copiar (ou Criar outro formulário).", "Monte os campos, salve e copie o código ou o link da página pronta.", "Se mudar os campos depois, copie o código de novo.", "Webhooks de entrada e chaves de API ficam na mesma tela."], "/marketing/captura"),
	marketing("mk-template", "Como crio um modelo de e-mail?", "modelo template layout rodape assinatura variaveis editor blocos imagem botao", ["Marketing > Modelos.", "Escolha um pronto ou crie do zero com blocos.", "O rodapé vale para todos; o descadastro entra sozinho."], "/marketing/modelos"),
	marketing("mk-campaign", "Como envio uma campanha?", "campanha disparar enviar para a lista newsletter remarketing aquecimento agendar relatorio", ["Marketing > Campanhas.", "Escolha nome, modelo, assunto e lista; agende se quiser.", "Clique em Revisar, leia os avisos e confirme."], "/marketing/campanhas"),
	marketing("mk-series", "A IA pode criar uma sequência de campanhas?", "ia serie de campanhas gerar todos os e-mails com inteligencia artificial", ["Marketing > Campanhas.", "No quadro de criar com IA, conte o conteúdo e o objetivo.", "Revise cada e-mail antes de agendar."], "/marketing/campanhas"),
	marketing("mk-funnel", "Como crio um funil automático?", "funil automacao sequencia fluxo boas vindas esperar condicao gatilho ativar testar", ["Marketing > Funis.", "Escolha um ponto de partida ou use Criar com IA.", "Monte os blocos, escreva os e-mails, Salvar e ativar.", "Use Testar para receber como um lead."], "/marketing/funis"),
	marketing("mk-confirmation", "Onde ajusto o e-mail de confirmação de inscrição?", "confirmacao dupla opt in inscricao texto aprovar ia", ["Marketing > Confirmação.", "Peça o texto à IA ou escreva, e aprove: só o aprovado é usado."], "/marketing/confirmacao"),
	marketing("mk-sending", "Onde configuro o remetente do marketing?", "remetente envio dominio ses amazon verificacao dns de quem sai o e-mail pausa limite", ["Marketing > Envio.", "Confira o remetente e as verificações. Todas precisam estar certas."], "/marketing/envio"),
	marketing("mk-whatsapp", "Como conecto o WhatsApp?", "whatsapp evolution instancia token qr code audio funil conectar", ["Marketing > WhatsApp e avisos.", "Informe o endereço do servidor e o token da instância e envie um teste.", "Nos funis, use o bloco WhatsApp. Só recebe quem autorizou."], "/marketing/whatsapp"),
	marketing("mk-alerts", "Como recebo aviso de novo lead no celular?", "aviso notificacao novo lead cadastro celular whatsapp push", ["Marketing > WhatsApp e avisos, quadro do topo.", "Ligue o aviso por notificação e/ou informe seu número.", "Clique em Salvar e testar.", "No celular, ative as notificações em Configurações > Entrada."], "/marketing/whatsapp"),
	marketing("mk-ai", "Onde coloco a chave de IA?", "chave de ia api openai anthropic claude gemini modelo configurar inteligencia artificial", ["Marketing > IA.", "Cole a chave, escolha o modelo e marque Usar este.", "A chave fica só neste navegador."], "/marketing/ia"),
	marketing("mk-backup", "Como faço backup do marketing?", "backup copia restaurar marketing exportar", ["Marketing > Backup."], "/marketing/backup"),

	// Configurações
	settings("profile", "Como mudo meu nome ou foto?", "perfil nome foto avatar conta dados", [ACCOUNT, "Clique em Conta."], "/settings/account"),
	settings("signature", "Como crio minha assinatura de e-mail?", "assinatura signature rodape do e-mail nome embaixo", [ACCOUNT, "Em Conta, vá até Assinatura de e-mail."], "/settings/account"),
	settings("language", "Como mudo o idioma ou o fuso horário?", "idioma lingua portugues ingles fuso horario hora errada", [ACCOUNT, "Em Conta, escolha Idioma e fuso horário."], "/settings/account"),
	settings("theme", "Como ativo o tema escuro?", "tema escuro claro dark aparencia cor da tela", [ACCOUNT, "Clique em Entrada e escolha o Tema."], "/settings/inbox"),
	settings("auto-reply", "Como configuro uma resposta automática?", "resposta automatica ausencia ferias auto reply fora do escritorio", [ACCOUNT, "Clique em Entrada, seção Resposta automática."], "/settings/inbox"),
	settings("notifications", "Como ativo as notificações?", "notificacao notificacoes push celular avisar novo e-mail", [ACCOUNT, "Clique em Entrada, seção Notificações, e permita no navegador.", "No celular, instale o app pela opção Adicionar à tela inicial e ative lá."], "/settings/inbox"),
	settings("inbox-options", "Onde mudo o jeito que a caixa de entrada aparece?", "conversa agrupar painel de leitura atalhos imagens remotas visualizacao lixeira dias", [ACCOUNT, "Clique em Entrada."], "/settings/inbox"),
	settings("password", "Como troco minha senha?", "senha password trocar alterar redefinir esqueci", [ACCOUNT, "Clique em Segurança, seção de senha.", "Se não consegue entrar, use Esqueci a senha na tela de login."], "/settings/security"),
	settings("two-step", "Como protejo minha conta (2 etapas e chave de acesso)?", "verificacao em duas etapas 2fa totp autenticador passkey chave de acesso biometria seguranca dispositivos", [ACCOUNT, "Clique em Segurança.", "Cadastre uma chave de acesso (e uma reserva) ou o aplicativo autenticador."], "/settings/security"),
	settings("api-keys", "Onde crio uma chave de API?", "chave de api token jmap integracao programador mcp", [ACCOUNT, "Clique em Chaves de API."], "/settings/api-keys"),
	settings("app-passwords", "Como uso meu e-mail no celular ou em outro programa?", "senha de aplicativo imap outlook thunderbird apple mail calendario caldav carddav sincronizar celular", [ACCOUNT, "Clique em Senhas de aplicativo e crie uma para cada aparelho ou programa."], "/settings/app-passwords"),
	settings("import", "Como importo e-mails de outro provedor?", "importar migrar gmail takeout imap mbox eml trazer e-mails antigos contatos calendario", [ACCOUNT, "Clique em Importar e escolha o arquivo ou a conta IMAP."], "/settings/import"),
	settings("export", "Como exporto meus dados?", "exportar baixar copia dos meus e-mails dados", [ACCOUNT, "Clique em Exportar."], "/settings/export"),

	// Administração
	admin("admin", "Onde fica a Administração?", "admin administracao painel gerenciar sistema", [ADMIN + "."], "/admin"),
	admin("mailboxes", "Como crio um novo endereço de e-mail?", "criar caixa de correio novo email endereco apelido alias conta suporte contato", [ADMIN + ".", "Clique em Caixas de correio > Criar caixa de correio.", "Apelidos ficam dentro da caixa."], "/mailboxes"),
	admin("domains", "Como adiciono um domínio?", "dominio adicionar dns mx cloudflare verificar", [ADMIN + ".", "Clique em Domínios > Adicionar domínio e siga a configuração de DNS."], "/domains", "domains"),
	admin("deliverability", "Meus e-mails caem no spam do destinatário. Onde vejo?", "entregabilidade spf dkim dmarc devolucao bounce reputacao relatorio suprimidos ses mta sts", [ADMIN + ".", "Clique em Entregabilidade para ver SPF, DKIM, DMARC, devoluções e a lista de bloqueados."], "/deliverability", "domains"),
	admin("routing", "Como encaminho ou rejeito e-mails do domínio?", "roteamento encaminhar rejeitar bloquear remetente catch all pega tudo", [ADMIN + ".", "Clique em Roteamento."], "/routing", "domains"),
	admin("webhooks", "Onde configuro webhooks?", "webhook integracao avisar outro sistema", [ADMIN + ".", "Clique em Webhooks."], "/webhooks"),
	admin("spam-filter", "Onde ajusto o filtro de spam do sistema?", "filtro de spam spamhaus urlhaus sistema", [ADMIN + ".", "Clique em Filtro de spam."], "/spam-filter"),
	admin("accounts", "Como crio uma conta para outra pessoa?", "usuario novo conta funcionario permissao acesso compartilhar caixa equipe", [ADMIN + ".", "Clique em Contas.", "O gerenciamento de contas pode exigir licença."], "/accounts", "admin"),
	admin("general", "Como mudo o e-mail de login do administrador?", "geral e-mail de login trocar administrador configuracoes do sistema", [ADMIN + ".", "Clique em Geral."], "/general"),
	admin("activity", "Onde vejo o que aconteceu no sistema?", "atividade logs registro auditoria historico quem entrou", [ADMIN + ".", "Clique em Atividade."], "/activity"),
	admin("backups", "Como faço backup dos e-mails?", "backup copia de seguranca restaurar banco de dados", [ADMIN + ".", "Clique em Backups para gerar agora ou agendar.", "O Marketing tem o backup próprio, em Marketing > Backup."], "/backups"),
	admin("branding", "Como mudo o nome e o logo do app?", "marca logo nome do app icone personalizar licenca", [ADMIN + ".", "Clique em Marca. A personalização exige licença ativa."], "/branding"),
	admin("agent", "Onde configuro o assistente de IA dos e-mails?", "agente assistente ia responder e-mails automaticamente rascunho", [ADMIN + ".", "Clique em Agente."], "/agent"),
	admin("update", "Como atualizo o sistema?", "atualizar versao migracao banco update", [ADMIN + ", Visão geral.", "O quadro de atualização aplica só as mudanças do banco; o código é publicado por quem cuida da instalação."], "/admin"),

	{ id: "sign-out", area: "Conta", title: "Como saio ou troco de conta?", keywords: "sair logout deslogar trocar de conta encerrar sessao", steps: ["Abra o menu da sua conta, no canto superior direito.", "Clique em Sair."], href: "/inbox" },
];
