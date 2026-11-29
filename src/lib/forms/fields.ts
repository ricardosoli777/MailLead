/** The questions an owner can build, and what a visitor may answer. Used by booking and capture forms. */
import { countryName, DIAL_CODES, readDialPhone } from "./countries";
import type { FieldType, FormAnswers, FormField, ReadAnswers } from "./types";

export const FIELD_TYPES: FieldType[] = [
	"text", "textarea", "phone", "email", "number", "money", "date", "time", "url", "instagram",
	"select", "radio", "checkboxes", "yesno", "accept", "rating", "country", "state", "cpf", "cnpj", "cep", "section", "fullname", "address",
];
/** The parts of a full address, in the order a form posts them. */
export const ADDRESS_PARTS = ["cep", "street", "number", "complement", "room", "block", "district", "city", "state"] as const;
export const ADDRESS_REQUIRED: readonly string[] = ["street", "number", "city", "state"];
/** The contact keeps at most 20 extra values, so a form asks at most that many. */
export const MAX_FIELDS = 20;
export const MAX_OPTIONS = 30;
export const BRAZIL_STATES = "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" ");
export const YES_NO = ["Sim", "Não"];
export const ACCEPTED = "Aceito";
export const DEFAULT_WHATSAPP_CONSENT = "Quero receber mensagens e áudios pelo WhatsApp.";

// Name and e-mail are always there, and the others are inputs the forms already use.
const RESERVED = new Set(["email", "e-mail", "nome", "name", "website", "whatsapp_phone", "whatsapp_ok", "__proto__"]);

export const fieldType = (field: FormField): FieldType => field.type ?? "text";
export const hasOptions = (type: FieldType) => type === "select" || type === "radio" || type === "checkboxes";

/** The owner's questions from untrusted input. A choice without options is left out. */
export function readFields(input: unknown): FormField[] {
	const fields: FormField[] = [];
	for (const raw of Array.isArray(input) ? (input as Record<string, unknown>[]) : []) {
		if (fields.length >= MAX_FIELDS) break;
		const label = typeof raw?.label === "string" ? raw.label.trim().slice(0, 60) : "";
		const key = label.toLowerCase();
		if (!key || RESERVED.has(key) || fields.some((field) => field.key === key)) continue;
		const type = FIELD_TYPES.find((item) => item === raw.type) ?? "text";
		const field: FormField = { key, label, required: type !== "section" && raw.required === true };
		if (type !== "text") field.type = type;
		if (hasOptions(type)) {
			const options = [...new Set((Array.isArray(raw.options) ? raw.options : []).filter((item): item is string => typeof item === "string").map((item) => item.trim().slice(0, 80)).filter(Boolean))].slice(0, MAX_OPTIONS);
			if (!options.length) continue;
			field.options = options;
		}
		const help = typeof raw.help === "string" ? raw.help.trim().slice(0, 200) : "";
		if (help) field.help = help;
		if (type === "phone" && raw.anyCountry === true) field.anyCountry = true;
		fields.push(field);
	}
	return fields;
}

const oneLine = (value: string, max: number) => value.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);

function validCpf(digits: string): boolean {
	if (digits.length !== 11 || /^(\d)\1+$/.test(digits)) return false;
	return [9, 10].every((size) => {
		let sum = 0;
		for (let index = 0; index < size; index++) sum += Number(digits[index]) * (size + 1 - index);
		return ((sum * 10) % 11) % 10 === Number(digits[size]);
	});
}

/** Also the alphanumeric CNPJ issued since 2026: each character counts as its code minus 48. */
function validCnpj(value: string): boolean {
	if (!/^[0-9A-Z]{12}\d{2}$/.test(value) || /^(.)\1+$/.test(value)) return false;
	return [12, 13].every((size) => {
		let sum = 0;
		for (let index = 0; index < size; index++) sum += (value.charCodeAt(index) - 48) * (((size - 1 - index) % 8) + 2);
		const rest = sum % 11;
		return (rest < 2 ? 0 : 11 - rest) === Number(value[size]);
	});
}

/** One line from the parts, or "" when nothing was typed and null when a needed part is missing. */
function readAddress(raw: unknown): string | null {
	const typed = Array.isArray(raw) ? raw : [];
	const part = Object.fromEntries(ADDRESS_PARTS.map((name, index) => [name, typeof typed[index] === "string" ? oneLine(typed[index], name === "street" ? 100 : 60) : ""])) as Record<(typeof ADDRESS_PARTS)[number], string>;
	if (!ADDRESS_PARTS.some((name) => part[name])) return "";
	if (!part.street || !part.number || !part.city || !BRAZIL_STATES.includes(part.state)) return null;
	const cep = part.cep.replace(/[.\s-]/g, "");
	if (cep && !/^\d{8}$/.test(cep)) return null;
	return [
		part.street, part.number, part.complement, part.room && `Sala ${part.room}`, part.block && `Bloco ${part.block}`,
		part.district, `${part.city} - ${part.state}`, cep && `CEP ${cep.slice(0, 5)}-${cep.slice(5)}`,
	].filter(Boolean).join(", ");
}

/** The name box becomes "full name" when the owner added that field. */
export const fullNameField = (fields: FormField[]) => fields.find((field) => field.type === "fullname");
export const isFullName = (name: string) => /\p{L}+\.?\s+(.*\s)?\p{L}{2,}/u.test(name.trim());

/** The value kept for one field, or null when it is not a valid answer. */
function readValue(field: FormField, raw: string): string | null {
	const type = fieldType(field);
	if (type === "textarea") return raw.replace(/\r\n/g, "\n").slice(0, 1000);
	const value = oneLine(raw, type === "text" ? 500 : 200);
	switch (type) {
		case "text": return value;
		case "phone": {
			const digits = readDialPhone(value, field.anyCountry);
			return digits ? `+${digits}` : null;
		}
		case "email": return /^\S+@\S+\.\S+$/.test(value) ? value.toLowerCase() : null;
		case "number": return /^-?\d{1,15}([.,]\d{1,6})?$/.test(value) ? value : null;
		case "money": {
			const amount = value.replace(/^R\$\s*/, "");
			return /^(\d{1,15}|\d{1,3}(\.\d{3}){1,4})(,\d{1,2})?$/.test(amount) ? `R$ ${amount}` : null;
		}
		case "date": {
			const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
			const date = match ? new Date(`${value}T12:00:00Z`) : null;
			return match && date && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? `${match[3]}/${match[2]}/${match[1]}` : null;
		}
		case "time": return /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
		case "url": {
			// Only web addresses: a "javascript:" or "data:" answer is refused.
			const address = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
			try {
				const url = new URL(address);
				return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") && !/\s/.test(value) ? address : null;
			} catch {
				return null;
			}
		}
		case "instagram": {
			const handle = value.replace(/^@|^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/$/, "");
			return /^[A-Za-z0-9._]{1,30}$/.test(handle) ? `@${handle}` : null;
		}
		case "select":
		case "radio": return field.options?.includes(value) ? value : null;
		case "yesno": return YES_NO.includes(value) ? value : null;
		case "accept": return ACCEPTED;
		case "rating": return /^([0-9]|10)$/.test(value) ? value : null;
		case "country": return DIAL_CODES.some((country) => country.iso === value) ? countryName(value, "pt-BR") : null;
		case "state": return BRAZIL_STATES.includes(value) ? value : null;
		case "cpf": {
			const digits = value.replace(/[.\s-]/g, "");
			return /^\d+$/.test(digits) && validCpf(digits) ? digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : null;
		}
		case "cnpj": {
			const code = value.replace(/[.\s/-]/g, "").toUpperCase();
			return validCnpj(code) ? code.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5") : null;
		}
		case "cep": {
			const digits = value.replace(/[.\s-]/g, "");
			return /^\d{8}$/.test(digits) ? `${digits.slice(0, 5)}-${digits.slice(5)}` : null;
		}
		default: return null;
	}
}

/** Only the fields the form asks for are kept; the first one missing or invalid stops the submission. */
export function readAnswers(fields: FormField[], input: unknown): ReadAnswers {
	const given = (input && typeof input === "object" && !Array.isArray(input) ? input : {}) as FormAnswers;
	const values: Record<string, string> = {};
	for (const field of fields) {
		// The full name is the form's own name box.
		if (fieldType(field) === "section" || fieldType(field) === "fullname") continue;
		const raw: unknown = Object.hasOwn(given, field.key) ? given[field.key] : "";
		let value: string | null = "";
		if (fieldType(field) === "address") {
			value = readAddress(raw);
		} else if (fieldType(field) === "checkboxes") {
			const ticked = (Array.isArray(raw) ? raw : [raw]).filter((item) => typeof item === "string" && item !== "");
			if (ticked.some((item) => !field.options?.includes(item as string))) value = null;
			else value = field.options?.filter((option) => ticked.includes(option)).join(", ") ?? "";
		} else {
			const typed = typeof raw === "string" ? raw.trim() : "";
			if (typed) value = readValue(field, typed);
		}
		if (value === null) return { ok: false, field: field.label, problem: "invalid" };
		if (value) values[field.key] = value;
		else if (field.required) return { ok: false, field: field.label, problem: "missing" };
	}
	return { ok: true, values };
}

/** "Label: answer" lines for a calendar event or a message to the owner. */
export const answerLines = (fields: FormField[], values: Record<string, string>) =>
	fields.filter((field) => Object.hasOwn(values, field.key)).map((field) => `${field.label}: ${values[field.key]}`);
