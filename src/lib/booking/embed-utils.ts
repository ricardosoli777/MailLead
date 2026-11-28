/** Messages the embedded page sends so the host page can fit the iframe to it. */
export const EMBED_HEIGHT_MESSAGE = "maillead:height";

/** The code the owner pastes into another page. An empty slug embeds the list of meeting types. */
export function bookingEmbedCode(origin: string, username: string, slug = ""): string {
	const path = [username, slug].filter(Boolean).map(encodeURIComponent).join("/");
	const id = `maillead-${path.replace(/[^a-z0-9]+/gi, "-")}`;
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
