// Words the server puts into calendar mail and answers. The interface catalogs are client text; these are
// sentences written into messages, so they only come in Portuguese and English.

const english = {
	invitation: (title: string) => `Invitation: ${title}`,
	invitationBody: (title: string) => `You are invited to ${title}.`,
	updated: (title: string) => `Updated invitation: ${title}`,
	updatedBody: (title: string) => `This event has been updated: ${title}.`,
	cancelled: (title: string) => `Cancelled: ${title}`,
	cancelledBody: (title: string) => `This event has been cancelled: ${title}.`,
	replySubject: { accepted: "Accepted", tentative: "Tentatively accepted", declined: "Declined", counter: "New time proposed" },
	replyVerb: { accepted: "accepted", tentative: "tentatively accepted", declined: "declined", counter: "proposed a new time for" },
	proposedTime: "Proposed time",
	tooManyAttempts: "Too many booking attempts. Try again in a minute.",
	missingDetails: "Enter your name, email, and a time.",
	invalidDetails: "Check the guest emails and meeting notes.",
	slotTaken: "That time is no longer available.",
	clientLimit: "This e-mail cannot book another time. Please contact the organiser.",
	eventNotFound: "Booking event not found",
	robotCheck: "Confirm you are not a robot and try again.",
	fieldMissing: "Fill in the field {field}.",
	fieldInvalid: "Check the field {field}.",
	fullName: "Enter your full name.",
	whatsappInvalid: "Enter your WhatsApp with the area code.",
	marketingConfirmNotice: "After booking you will get an e-mail asking whether you also want our news. Nothing is sent unless you confirm.",
	marketingNotice: "By booking, you agree to receive e-mails about this meeting and news from us. You can unsubscribe at any time.",
};

const portuguese: typeof english = {
	invitation: (title) => `Convite: ${title}`,
	invitationBody: (title) => `Você recebeu um convite para ${title}.`,
	updated: (title) => `Convite atualizado: ${title}`,
	updatedBody: (title) => `Este evento foi atualizado: ${title}.`,
	cancelled: (title) => `Cancelado: ${title}`,
	cancelledBody: (title) => `Este evento foi cancelado: ${title}.`,
	replySubject: { accepted: "Aceito", tentative: "Talvez", declined: "Recusado", counter: "Novo horário proposto" },
	replyVerb: { accepted: "aceitou o convite", tentative: "respondeu talvez ao convite", declined: "recusou o convite", counter: "propôs um novo horário para" },
	proposedTime: "Horário proposto",
	tooManyAttempts: "Muitas tentativas de agendamento. Tente novamente em um minuto.",
	missingDetails: "Informe seu nome, e-mail e um horário.",
	invalidDetails: "Confira os e-mails dos convidados e as observações.",
	slotTaken: "Esse horário não está mais disponível.",
	clientLimit: "Não é possível marcar mais um horário com este e-mail. Fale com quem organiza.",
	eventNotFound: "Agendamento não encontrado",
	robotCheck: "Confirme que você não é um robô e tente de novo.",
	fieldMissing: "Preencha o campo {field}.",
	fieldInvalid: "Confira o campo {field}.",
	fullName: "Informe seu nome completo.",
	whatsappInvalid: "Informe o WhatsApp com DDD.",
	marketingConfirmNotice: "Depois de agendar, você recebe um e-mail perguntando se também quer nossas novidades. Nada é enviado sem a sua confirmação.",
	marketingNotice: "Ao agendar, você aceita receber e-mails sobre esta reunião e novidades nossas. Você pode sair quando quiser.",
};

export function calendarText(locale: string) {
	return locale.toLowerCase().startsWith("pt") ? portuguese : english;
}
