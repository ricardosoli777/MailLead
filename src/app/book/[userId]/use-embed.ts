"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { EMBED_HEIGHT_MESSAGE } from "@/lib/booking/embed-utils";
import { isEmbedPath } from "@/lib/security/embed";

/** Whether the page is the embeddable one, and the ref whose height the host page is told about. */
export function useEmbed() {
	const embedded = isEmbedPath(usePathname() ?? "");
	const [element, ref] = useState<HTMLElement | null>(null);
	useEffect(() => {
		if (!embedded || !element || window.parent === window) return;
		const observer = new ResizeObserver(() => window.parent.postMessage({ type: EMBED_HEIGHT_MESSAGE, height: Math.ceil(element.getBoundingClientRect().height) }, "*"));
		observer.observe(element);
		return () => observer.disconnect();
	}, [embedded, element]);
	return { embedded, ref };
}
