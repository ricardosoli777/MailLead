"use client";

/** The owner's questions as the visitor fills them in. */
import { useMemo, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { countryChoices, joinDialPhone } from "@/lib/forms/countries";
import { ACCEPTED, ADDRESS_PARTS, ADDRESS_REQUIRED, BRAZIL_STATES, fieldType, YES_NO } from "@/lib/forms/fields";
import type { FormAnswers, FormField } from "@/lib/forms/types";
import type { TranslationKey } from "@/lib/i18n/types";

const labelClass = "block text-sm font-medium text-neutral-700";
const choiceClass = "flex cursor-pointer items-start gap-2 text-sm text-neutral-700";
const choiceBox = "mt-0.5 h-4 w-4 shrink-0 accent-blue-600";

const INPUT_TYPES: Record<string, string> = { email: "email", date: "date", time: "time", rating: "number" };

/** Country code and number. Locked to +55 unless the field takes any country. */
export function PhoneInput({ label, anyCountry, required, value = "", onChange }: { label: string; anyCountry?: boolean; required?: boolean; value?: string; onChange: (value: string) => void }) {
	const { t, locale } = useLanguage();
	const countries = useMemo(() => (anyCountry ? countryChoices(locale) : []), [anyCountry, locale]);
	// What was already typed comes back when the dialog is opened again.
	const [, dial, rest] = /^\+(\d+) (.*)$/.exec(value) ?? [];
	const [iso, setIso] = useState(() => (!dial || dial === "55" ? "BR" : countries.find((country) => country.dial === dial)?.iso ?? "BR"));
	const [number, setNumber] = useState(rest ?? value);
	const emit = (nextIso: string, nextNumber: string) => onChange(joinDialPhone(countries.find((country) => country.iso === nextIso)?.dial, nextNumber));
	return (
		<div className="mt-2 flex gap-2">
			{anyCountry
				? <Select aria-label={t("formBuilder.countryCode")} containerClassName="w-36 shrink-0" className="w-full" value={iso} onChange={(event) => { setIso(event.target.value); emit(event.target.value, number); }}>{countries.map((country) => <option key={country.iso} value={country.iso}>{country.name} +{country.dial}</option>)}</Select>
				: <span className="flex shrink-0 items-center rounded-md border border-neutral-200 bg-neutral-100 px-3 text-sm text-neutral-600">+55</span>}
			<Input type="tel" aria-label={label} placeholder={t("formBuilder.phoneHint")} autoComplete="tel-national" maxLength={30} required={required} value={number} onChange={(event) => { setNumber(event.target.value); emit(iso, event.target.value); }} className="min-w-0 flex-1" />
		</div>
	);
}

function AddressInputs({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
	const { t } = useLanguage();
	const parts = ADDRESS_PARTS.map((_, index) => value[index] ?? "");
	const set = (index: number, text: string) => onChange(parts.map((part, at) => (at === index ? text : part)));
	return (
		<div className="mt-2 grid gap-2 sm:grid-cols-2">
			{ADDRESS_PARTS.map((part, index) => {
				const label = `${t(`formBuilder.address.${part}` as TranslationKey)}${ADDRESS_REQUIRED.includes(part) ? "" : ` (${t("formBuilder.optional")})`}`;
				return part === "state"
					? <Select key={part} aria-label={label} containerClassName="w-full" className="w-full" value={parts[index]} onChange={(event) => set(index, event.target.value)}><option value="">{label}</option>{BRAZIL_STATES.map((state) => <option key={state} value={state}>{state}</option>)}</Select>
					: <Input key={part} aria-label={label} placeholder={label} maxLength={part === "street" ? 100 : 60} value={parts[index]} onChange={(event) => set(index, event.target.value)} className={part === "street" ? "sm:col-span-2" : undefined} />;
			})}
		</div>
	);
}

function Field({ field, value, onChange }: { field: FormField; value: string | string[]; onChange: (value: string | string[]) => void }) {
	const { t, locale } = useLanguage();
	const type = fieldType(field);
	const text = typeof value === "string" ? value : "";
	const list = Array.isArray(value) ? value : [];
	const countries = useMemo(() => (type === "country" ? countryChoices(locale) : []), [type, locale]);
	const title = <>{field.label} {field.required && <span aria-hidden="true">*</span>}</>;
	const help = field.help ? <span className="mt-1 block text-xs font-normal text-neutral-500">{field.help}</span> : null;

	if (type === "section") return <div><p className="text-sm font-semibold text-neutral-900">{field.label}</p>{help}</div>;
	if (type === "accept") return <label className={choiceClass}><input type="checkbox" className={choiceBox} required={field.required} checked={!!text} onChange={(event) => onChange(event.target.checked ? ACCEPTED : "")} /><span>{title}{help}</span></label>;
	if (type === "radio" || type === "checkboxes" || type === "yesno") {
		const options = type === "yesno" ? YES_NO : field.options ?? [];
		const many = type === "checkboxes";
		return (
			<fieldset className="space-y-2">
				<legend className={labelClass}>{title}{help}</legend>
				{options.map((option) => (
					<label key={option} className={choiceClass}>
						<input type={many ? "checkbox" : "radio"} name={field.key} className={choiceBox} required={field.required && !many} checked={many ? list.includes(option) : text === option}
							onChange={(event) => onChange(many ? (event.target.checked ? [...list, option] : list.filter((item) => item !== option)) : option)} />
						<span>{type === "yesno" ? t(option === YES_NO[0] ? "formBuilder.yes" : "formBuilder.no") : option}</span>
					</label>
				))}
			</fieldset>
		);
	}
	if (type === "phone") return <div><p className={labelClass}>{title}</p>{help}<PhoneInput label={field.label} anyCountry={field.anyCountry} required={field.required} value={text} onChange={onChange} /></div>;
	if (type === "address") return <fieldset><legend className={labelClass}>{title}</legend>{help}<AddressInputs value={list} onChange={onChange} /></fieldset>;

	let control;
	if (type === "textarea") control = <Textarea className="mt-2 resize-y" rows={3} maxLength={1000} required={field.required} value={text} onChange={(event) => onChange(event.target.value)} />;
	else if (type === "select" || type === "state" || type === "country") {
		const options = type === "country" ? countries.map((country) => [country.iso, country.name]) : (type === "state" ? BRAZIL_STATES : field.options ?? []).map((option) => [option, option]);
		control = <Select containerClassName="mt-2" className="w-full" required={field.required} value={text} onChange={(event) => onChange(event.target.value)}><option value="">{t("formBuilder.choose")}</option>{options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</Select>;
	} else control = <Input className="mt-2" type={INPUT_TYPES[type] ?? "text"} min={type === "rating" ? 0 : undefined} max={type === "rating" ? 10 : undefined} inputMode={type === "number" || type === "money" ? "decimal" : type === "cpf" || type === "cep" ? "numeric" : undefined} maxLength={type === "text" ? 500 : 200} required={field.required} value={text} onChange={(event) => onChange(event.target.value)} />;
	return <label className={labelClass}>{title}{help}{control}</label>;
}

/** The full name is the page's own name box, so it is not repeated here. */
export function FormFields({ fields, values, onChange }: { fields: FormField[]; values: FormAnswers; onChange: (values: FormAnswers) => void }) {
	return <>{fields.filter((field) => field.type !== "fullname").map((field) => <Field key={field.key} field={field} value={values[field.key] ?? ""} onChange={(value) => onChange({ ...values, [field.key]: value })} />)}</>;
}
