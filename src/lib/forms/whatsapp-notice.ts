/** The optional phone field and the submit action carry the notice; legacy embeds keep their checkbox flow. */
export const WHATSAPP_NOTICE_VERSION = "provided-phone-v1";
export function whatsappNotice(text: string): string {
	const purpose = text.trim().replace(/^quero receber\s+/i, "").replace(/^[Mm]ensagens/, "mensagens").replace(/[.!?]+$/, "");
	return `WhatsApp opcional. Ao informar seu número e enviar este formulário, você autoriza receber ${purpose || "mensagens pelo WhatsApp"}, sobre este cadastro e o conteúdo solicitado. Você pode pedir para parar a qualquer momento.`;
}
