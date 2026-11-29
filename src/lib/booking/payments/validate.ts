import { getDb } from "@/db";
import { bookingPayments } from "@/db/schema";
import { readBookingPrice } from "./utils";
import { stripeConfig } from "./stripe";

/** Never silently downgrade an invalid paid type to a free one. Check before writing the meeting type. */
export async function paymentOptionsError(env: CloudflareEnv, user: { isPrimaryAdmin: boolean }, body: unknown): Promise<string | null> {
	const payment = (body as { options?: { payment?: unknown } } | null)?.options?.payment;
	if (payment === undefined || payment === null) return null;
	if (!user.isPrimaryAdmin) return "Somente o administrador principal pode configurar reuniões pagas.";
	if (!readBookingPrice(payment)) return "Informe o preço entre 1,00 e 1.000.000,00, em BRL, USD ou EUR.";
	try {
		if (!await stripeConfig(env)) return "Configure o Stripe em Calendário > Pagamentos antes de cobrar por reuniões.";
		await getDb(env).select({ id: bookingPayments.bookingId }).from(bookingPayments).limit(1);
	} catch { return "Aplique a atualização do banco e confira as chaves do Stripe antes de ativar pagamentos."; }
	return null;
}
