"use client";

/** Where the owner builds a form: ready-made fields, any type, order, required and options. */
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FIELD_TYPES, fieldType, hasOptions, MAX_FIELDS } from "@/lib/forms/fields";
import type { FieldType, FormField } from "@/lib/forms/types";
import type { TranslationKey } from "@/lib/i18n/types";
import { FIELD_PRESETS, newField, WHATSAPP_PRESET } from "./presets";
import type { FormBuilderProps } from "./builder-types";

const chip = "h-8 rounded-full px-3 text-xs";

export function FormBuilder({ fields, onChange, whatsapp }: FormBuilderProps) {
	const { t } = useLanguage();
	const room = fields.length < MAX_FIELDS;
	const typeName = (type: FieldType) => t(`formBuilder.type.${type}` as TranslationKey);
	const set = (index: number, patch: Partial<FormField>) => onChange(fields.map((field, at) => (at === index ? { ...field, ...patch } : field)));
	const move = (index: number, step: number) => {
		const next = [...fields];
		[next[index], next[index + step]] = [next[index + step], next[index]];
		onChange(next);
	};
	const used = (label: string) => fields.some((field) => field.label.trim().toLowerCase() === label.toLowerCase());
	const add = (type: FieldType, label: string) => onChange([...fields, newField(type, label)]);

	return (
		<div className="space-y-4">
			<p className="text-sm text-neutral-500">{t("formBuilder.fixed")}</p>
			{fields.map((field, index) => {
				const type = fieldType(field);
				const label = field.label.trim().toLowerCase();
				const repeated = !!label && fields.findIndex((item) => item.label.trim().toLowerCase() === label) !== index;
				return (
					<div key={index} className="space-y-2 rounded-xl border border-neutral-200 p-3">
						<div className="flex flex-wrap items-center gap-2">
							<Input className="min-w-40 flex-1" aria-label={t("formBuilder.question")} placeholder={t("formBuilder.question")} maxLength={60} value={field.label} onChange={(event) => set(index, { label: event.target.value })} />
							<Select aria-label={t("formBuilder.type")} containerClassName="shrink-0" value={type} onChange={(event) => set(index, { type: event.target.value as FieldType })}>
								{FIELD_TYPES.map((item) => <option key={item} value={item}>{typeName(item)}</option>)}
							</Select>
						</div>
						{(repeated || !label || label === "nome" || label === "e-mail" || label === "email") && <p className="text-xs text-amber-700">{t(!label ? "formBuilder.needLabel" : "formBuilder.repeated")}</p>}
						{hasOptions(type) && <>
							<Textarea aria-label={t("formBuilder.options")} placeholder={t("formBuilder.options")} rows={3} value={(field.options ?? []).join("\n")} onChange={(event) => set(index, { options: event.target.value.split("\n") })} />
							{!(field.options ?? []).some((option) => option.trim()) && <p className="text-xs text-amber-700">{t("formBuilder.needOptions")}</p>}
						</>}
						{type === "phone" && <Select aria-label={t("formBuilder.countryCode")} containerClassName="w-full" className="w-full" value={field.anyCountry ? "any" : "br"} onChange={(event) => set(index, { anyCountry: event.target.value === "any" })}><option value="br">{t("formBuilder.lockBrazil")}</option><option value="any">{t("formBuilder.anyCountry")}</option></Select>}
						{type !== "fullname" && <Input aria-label={t("formBuilder.help")} placeholder={t("formBuilder.help")} maxLength={200} value={field.help ?? ""} onChange={(event) => set(index, { help: event.target.value })} />}
						<div className="flex flex-wrap items-center gap-2">
							{type !== "section" && <label className="mr-auto flex items-center gap-2 text-sm"><input type="checkbox" checked={field.required} onChange={(event) => set(index, { required: event.target.checked })} />{t("formBuilder.required")}</label>}
							<Button type="button" variant="outline" className={chip} disabled={index === 0} onClick={() => move(index, -1)}>{t("formBuilder.up")}</Button>
							<Button type="button" variant="outline" className={chip} disabled={index === fields.length - 1} onClick={() => move(index, 1)}>{t("formBuilder.down")}</Button>
							<Button type="button" variant="outline" className={chip} onClick={() => onChange(fields.filter((_, at) => at !== index))}>{t("formBuilder.remove")}</Button>
						</div>
					</div>
				);
			})}

			<div className="space-y-2">
				<p className="text-sm font-medium text-neutral-900">{t("formBuilder.ready")}</p>
				<div className="flex flex-wrap gap-2">
					{whatsapp && !whatsapp.value.enabled && <Button type="button" variant="outline" className={chip} onClick={() => whatsapp.onChange({ ...whatsapp.value, enabled: true })}>+ {WHATSAPP_PRESET}</Button>}
					{FIELD_PRESETS.filter(([, label]) => !used(label)).map(([type, label]) => <Button key={label} type="button" variant="outline" className={chip} disabled={!room} onClick={() => add(type, label)}>+ {label}</Button>)}
				</div>
				<p className="pt-2 text-sm font-medium text-neutral-900">{t("formBuilder.other")}</p>
				<div className="flex flex-wrap gap-2">
					{FIELD_TYPES.map((type) => <Button key={type} type="button" variant="outline" className={chip} disabled={!room} onClick={() => add(type, "")}>+ {typeName(type)}</Button>)}
				</div>
				{!room && <p className="text-xs text-amber-700">{t("formBuilder.full", { count: MAX_FIELDS })}</p>}
			</div>

			{whatsapp?.value.enabled && (
				<div className="space-y-2 rounded-xl border border-neutral-200 p-3">
					<div className="flex items-center justify-between gap-2">
						<p className="text-sm font-medium text-neutral-900">{WHATSAPP_PRESET}</p>
						<Button type="button" variant="outline" className={chip} onClick={() => whatsapp.onChange({ ...whatsapp.value, enabled: false })}>{t("formBuilder.remove")}</Button>
					</div>
					<p className="text-xs text-neutral-500">{t("formBuilder.whatsappHint")}</p>
					<Select aria-label={t("formBuilder.countryCode")} containerClassName="w-full" className="w-full" value={whatsapp.value.anyCountry ? "any" : "br"} onChange={(event) => whatsapp.onChange({ ...whatsapp.value, anyCountry: event.target.value === "any" })}><option value="br">{t("formBuilder.lockBrazil")}</option><option value="any">{t("formBuilder.anyCountry")}</option></Select>
					<Input aria-label={t("formBuilder.whatsappConsent")} placeholder={t("formBuilder.whatsappConsent")} maxLength={300} value={whatsapp.value.text} onChange={(event) => whatsapp.onChange({ ...whatsapp.value, text: event.target.value })} />
				</div>
			)}
		</div>
	);
}
