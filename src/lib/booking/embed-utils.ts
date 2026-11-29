/** Messages the embedded page sends so the host page can fit the iframe to it. */
export const EMBED_HEIGHT_MESSAGE = "maillead:height";

export type EmbedVariant = "inline" | "button" | "floating";

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A link to paste into an e-mail signature. */
export const signatureLink = (url: string, label: string) => `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;

/** The code the owner pastes into another page. An empty slug embeds the list of meeting types. */
export function bookingEmbedCode(origin: string, username: string, slug = "", variant: EmbedVariant = "inline", label = "Agendar horário"): string {
	const path = [username, slug].filter(Boolean).map(encodeURIComponent).join("/");
	const id = `maillead-${path.replace(/[^a-z0-9]+/gi, "-")}`;
	if (variant !== "inline") {
		const place = variant === "floating" ? "position:fixed;right:20px;bottom:20px;z-index:2147483000;box-shadow:0 6px 20px rgba(0,0,0,.25);" : "";
		return [
			`<button type="button" id="${id}-open" style="${place}padding:12px 20px;border:0;border-radius:999px;background:#2563eb;color:#fff;font:600 15px system-ui,sans-serif;cursor:pointer">${escapeHtml(label)}</button>`,
			`<dialog id="${id}" style="width:min(760px,95vw);height:min(760px,90vh);padding:0;border:0;border-radius:16px;background:#fff">`,
			`  <button type="button" aria-label="Fechar" style="float:right;margin:8px;border:0;background:none;color:#333;font-size:22px;cursor:pointer">&times;</button>`,
			// Lazy: nothing is loaded until the window is opened.
			`  <iframe src="${origin}/embed/${path}" title="Agendamento" loading="lazy" style="width:100%;height:calc(100% - 48px);border:0"></iframe>`,
			"</dialog>",
			"<script>",
			"(function () {",
			`  var dialog = document.getElementById("${id}");`,
			`  document.getElementById("${id}-open").onclick = function () { dialog.showModal(); };`,
			`  dialog.querySelector("button").onclick = function () { dialog.close(); };`,
			"})();",
			"</script>",
		].join("\n");
	}
	return [
		`<iframe id="${id}" src="${origin}/embed/${path}" title="Agendamento" loading="lazy" style="width:100%;min-height:600px;border:0"></iframe>`,
		"<script>",
		"addEventListener(\"message\", function (event) {",
		`  var frame = document.getElementById("${id}");`,
		`  if (event.origin === "${origin}" && frame && event.source === frame.contentWindow && event.data && event.data.type === "${EMBED_HEIGHT_MESSAGE}") frame.style.height = event.data.height + "px";`,
		"});",
		"</script>",
	].join("\n");
}
