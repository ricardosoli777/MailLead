/** The questions as plain HTML: the hosted capture page and the code pasted on another site. */
import { countryChoices, joinDialPhone } from "./countries";
import { ACCEPTED, ADDRESS_PARTS, ADDRESS_REQUIRED, BRAZIL_STATES, fieldType, YES_NO } from "./fields";
import type { FormAnswers, FormField } from "./types";

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value: string) => value.replace(/[&<>"']/g, (char) => escapes[char]);

/** The visitor picks the code only when the field takes any country; otherwise +55 is shown and cannot change. */
export function phoneHtml(name: string, dialName: string, label: string, anyCountry: boolean, value = "", required = false): string {
	const code = anyCountry
		? `<select name="${esc(dialName)}" aria-label="Código do país" style="width:11em;flex:none">${countryChoices("pt-BR").map((country) => `<option value="${country.dial}"${country.iso === "BR" ? " selected" : ""}>${esc(country.name)} +${country.dial}</option>`).join("")}</select>`
		: `<span style="flex:none;align-self:center">+55</span><input type="hidden" name="${esc(dialName)}" value="55">`;
	return `<div style="display:flex;gap:8px">${code}<input name="${esc(name)}" type="tel" placeholder="${esc(label)}" aria-label="${esc(label)}" maxlength="30" autocomplete="tel-national"${required ? " required" : ""} value="${esc(value)}" style="flex:1;min-width:0"></div>`;
}

const box = (type: "radio" | "checkbox", name: string, value: string, checked: boolean, text = value, required = false) =>
	`<label style="display:flex;gap:8px;align-items:flex-start;text-align:left"><input type="${type}" name="${esc(name)}" value="${esc(value)}"${checked ? " checked" : ""}${required ? " required" : ""} style="width:auto;margin-top:2px"> <span>${esc(text)}</span></label>`;

const ADDRESS_LABELS: Record<(typeof ADDRESS_PARTS)[number], string> = { cep: "CEP", street: "Rua ou avenida", number: "Número", complement: "Complemento", room: "Sala", block: "Bloco", district: "Bairro", city: "Cidade", state: "Estado" };

/** Every part posts under the same name, in order, so the server reads them as one list. */
function addressHtml(name: string, values: string[]): string {
	return ADDRESS_PARTS.map((part, index) => {
		const value = values[index] ?? "";
		const label = `${ADDRESS_LABELS[part]}${ADDRESS_REQUIRED.includes(part) ? "" : " (opcional)"}`;
		return part === "state"
			? `<select name="${esc(name)}" aria-label="${label}"><option value="">${label}</option>${BRAZIL_STATES.map((state) => `<option${state === value ? " selected" : ""}>${state}</option>`).join("")}</select>`
			: `<input name="${esc(name)}" type="text" placeholder="${label}" aria-label="${label}" maxlength="${part === "street" ? 100 : 60}" value="${esc(value)}">`;
	}).join("");
}

const INPUT_TYPES: Record<string, string> = { email: "email", date: "date", time: "time", rating: "number" };

export function fieldHtml(field: FormField, given: FormAnswers = {}): string {
	const type = fieldType(field);
	const name = `campo.${field.key}`;
	const raw = Object.hasOwn(given, field.key) ? given[field.key] : "";
	const value = Array.isArray(raw) ? "" : raw;
	const required = field.required ? " required" : "";
	const title = `${field.label}${field.required ? " *" : ""}`;
	const help = field.help ? `<small style="display:block">${esc(field.help)}</small>` : "";
	// The form's name box already asks for it.
	if (type === "fullname") return "";
	if (type === "address") return `<fieldset style="border:0;padding:0;text-align:left"><legend>${esc(title)}</legend>${help}${addressHtml(name, Array.isArray(raw) ? raw : [])}</fieldset>`;
	if (type === "section") return `<p style="text-align:left"><strong>${esc(field.label)}</strong>${help}</p>`;
	if (type === "accept") return `${box("checkbox", name, ACCEPTED, !!value, title, field.required)}${help}`;
	if (type === "radio" || type === "checkboxes" || type === "yesno") {
		const options = type === "yesno" ? YES_NO : field.options ?? [];
		const ticked = Array.isArray(raw) ? raw : [raw];
		// A group of checkboxes cannot require "at least one" in HTML; the server does.
		return `<fieldset style="border:0;padding:0;text-align:left"><legend>${esc(title)}</legend>${help}${options.map((option) => box(type === "checkboxes" ? "checkbox" : "radio", name, option, ticked.includes(option), option, field.required && type !== "checkboxes")).join("")}</fieldset>`;
	}
	// A short text keeps its name inside the box, as it did before there were types.
	if (type === "text") {
		const input = /telefone|whats|celular|fone/.test(field.key) ? "tel" : "text";
		return `${help}<input name="${esc(name)}" type="${input}" placeholder="${esc(field.label)}" aria-label="${esc(field.label)}" maxlength="500"${required} value="${esc(value)}">`;
	}
	const label = (control: string) => `<label style="display:block;text-align:left">${esc(title)}${help}${control}</label>`;
	if (type === "phone") return `<div style="text-align:left">${esc(title)}${help}${phoneHtml(name, `ddi.${field.key}`, field.label, !!field.anyCountry, value, field.required)}</div>`;
	if (type === "textarea") return label(`<textarea name="${esc(name)}" rows="3" maxlength="1000"${required}>${esc(value)}</textarea>`);
	if (type === "select" || type === "state" || type === "country") {
		const options: [string, string][] = type === "country" ? countryChoices("pt-BR").map((country) => [country.iso, country.name])
			: (type === "state" ? BRAZIL_STATES : field.options ?? []).map((option) => [option, option]);
		return label(`<select name="${esc(name)}"${required}><option value="">Escolha…</option>${options.map(([id, text]) => `<option value="${esc(id)}"${id === value ? " selected" : ""}>${esc(text)}</option>`).join("")}</select>`);
	}
	const extra = type === "rating" ? ' min="0" max="10"' : type === "number" || type === "money" ? ' inputmode="decimal"' : type === "cep" || type === "cpf" ? ' inputmode="numeric"' : "";
	return label(`<input name="${esc(name)}" type="${INPUT_TYPES[type] ?? "text"}" maxlength="200"${extra}${required} value="${esc(value)}">`);
}

/** What a posted form holds for these questions. */
export function readPosted(fields: FormField[], data: URLSearchParams): FormAnswers {
	return Object.fromEntries(fields.map((field) => {
		const name = `campo.${field.key}`;
		if (fieldType(field) === "checkboxes" || fieldType(field) === "address") return [field.key, data.getAll(name)];
		const value = data.get(name) ?? "";
		// The code is joined here, so a locked field refuses another country typed with "+".
		return [field.key, fieldType(field) === "phone" ? joinDialPhone(data.get(`ddi.${field.key}`), value) : value];
	}));
}
