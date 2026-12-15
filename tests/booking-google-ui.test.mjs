import assert from "node:assert/strict";
import test from "node:test";
import { loadComponent } from "./helpers/dom-component.mjs";

const ui = `
import React from "react";
export function Button({ children, variant, size, ...props }) { return <button {...props}>{children}</button>; }
export function Input(props) { return <input {...props}/>; }
export function Select(props) { return <select {...props}/>; }
`;

async function mount(t, reviewRequired = true, settings = { hidden: ["deleted"], blocking: ["primary", "deleted"], destination: "deleted" }) {
	globalThis.__googleCalendarUi = {
		calls: [], reviewAfterSave: false,
		data: { calendars: [{ id: "primary", name: "Current calendar", primary: true, color: "#123456", zone: "UTC" }],
			settings, reviewRequired },
	};
	const { GoogleCalendars } = await loadComponent("src/app/(calendar)/calendar/connections/google-calendars.tsx", {
		"@/components/language-provider": `export function useLanguage() { return {t:key=>key}; }`,
		"@/components/ui/button": ui, "@/components/ui/input": ui, "@/components/ui/select": ui,
		"@/lib/auth/client": `export async function authFetch(url,init) {
			const state=globalThis.__googleCalendarUi;
			if(init?.method==='PUT') { state.calls.push(JSON.parse(init.body)); state.data={...state.data,settings:JSON.parse(init.body),reviewRequired:state.reviewAfterSave}; return Response.json({done:true}); }
			return Response.json(state.data);
		}`,
	});
	const { act, createElement } = await import("react");
	const { createRoot } = await import("react-dom/client");
	const container = document.createElement("div"); document.body.appendChild(container);
	const root = createRoot(container);
	t.after(async () => { await act(async () => root.unmount()); container.remove(); });
	await act(async () => root.render(createElement(GoogleCalendars)));
	const button = key => [...container.querySelectorAll("button")].find(item => item.textContent === `calendar.googleCalendars.${key}`);
	const click = async key => act(async () => button(key).click());
	return { container, act, button, click };
}

test("unavailable calendar removal is explicit, requires a replacement destination, and only saves on request", async t => {
	const { container, act, button, click } = await mount(t);
	assert.match(container.textContent, /calendar.googleCalendars.review/);
	assert.match(container.textContent, /deleted/);
	assert.equal(button("save").disabled, true);
	await click("removeUnavailable");
	assert.deepEqual(globalThis.__googleCalendarUi.calls, [], "local cleanup does not persist choices");
	assert.equal(container.querySelector("select").value, "");
	assert.equal(button("save").disabled, true, "never choose a destination silently");
	await act(async () => {
		const select = container.querySelector("select"); select.value = "primary";
		select.dispatchEvent(new window.Event("change", { bubbles: true }));
	});
	assert.equal(button("save").disabled, false);
	await click("save");
	assert.deepEqual(globalThis.__googleCalendarUi.calls, [{ hidden: [], blocking: ["primary"], destination: "primary" }]);
	assert.doesNotMatch(container.textContent, /calendar.googleCalendars.review/);
	assert.match(container.textContent, /calendar.googleCalendars.saved/);
});

test("saving choices with a failed reread keeps the pause warning instead of showing success", async t => {
	const { container, click } = await mount(t, true, { hidden: [], blocking: ["primary"], destination: "primary" });
	globalThis.__googleCalendarUi.reviewAfterSave = true;
	await click("save");
	assert.equal(globalThis.__googleCalendarUi.calls.length, 1);
	assert.match(container.textContent, /calendar.googleCalendars.review/);
	assert.doesNotMatch(container.textContent, /calendar.googleCalendars.saved/);
});
