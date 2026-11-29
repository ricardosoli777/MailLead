/** One-click fields. Name and e-mail are always on the form, so they are not here. */
import type { FieldType, FormField } from "@/lib/forms/types";

export const WHATSAPP_PRESET = "WhatsApp com DDD";

export const FIELD_PRESETS: [FieldType, string][] = [
	["fullname", "Nome completo"],
	["phone", "Telefone com DDD"],
	["email", "Outro e-mail"],
	["cpf", "CPF"],
	["cnpj", "CNPJ"],
	["address", "Endereço completo"],
	["cep", "CEP"],
	["text", "Rua"],
	["text", "Número"],
	["text", "Complemento"],
	["text", "Sala"],
	["text", "Bloco"],
	["text", "Apartamento"],
	["text", "Andar"],
	["text", "Bairro"],
	["text", "Cidade"],
	["state", "Estado"],
	["country", "País"],
	["text", "Empresa"],
	["text", "Cargo"],
	["text", "RG"],
	["date", "Data de nascimento"],
	["instagram", "Instagram"],
	["url", "Site"],
	["textarea", "Observações"],
];

export const newField = (type: FieldType, label: string): FormField => ({ key: label.toLowerCase(), label, required: false, ...(type === "text" ? {} : { type }) });
