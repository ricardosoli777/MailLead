import {
	MAX_ATTACHMENT_COUNT,
	MAX_ATTACHMENT_SIZE,
	MAX_TOTAL_ATTACHMENT_SIZE,
} from "@/lib/email/attachments";
import { MimeLimitError, parseRawMime, type ParsedEmail } from "@/lib/email/parse";
import type { AttachmentContent } from "@/lib/email/attachment-types";

export function inboundAttachmentLimitReason(attachments: AttachmentContent[]): string | null {
	if (attachments.length > MAX_ATTACHMENT_COUNT) {
		return `Message rejected: more than ${MAX_ATTACHMENT_COUNT} attachments. Send fewer files or a download link.`;
	}
	let totalSize = 0;
	for (const attachment of attachments) {
		const size = attachment.content.byteLength;
		if (size > MAX_ATTACHMENT_SIZE) {
			return "Message rejected: an attachment exceeds 25 MB. Send a download link instead.";
		}
		totalSize += size;
		if (totalSize > MAX_TOTAL_ATTACHMENT_SIZE) {
			return "Message rejected: attachments exceed 25 MB in total. Send a download link instead.";
		}
	}
	return null;
}

export async function parseAndCheckInboundAttachments(
	raw: ArrayBuffer,
): Promise<{ parsed: ParsedEmail | null; rejectReason: string | null }> {
	try {
		const parsed = await parseRawMime(raw);
		const rejectReason = inboundAttachmentLimitReason(parsed.attachments);
		return { parsed: rejectReason ? null : parsed, rejectReason };
	} catch (error) {
		if (error instanceof MimeLimitError) return { parsed: null, rejectReason: error.message };
		console.warn("Inbound MIME parse failed", error);
		return { parsed: null, rejectReason: "Message rejected: the message could not be parsed." };
	}
}

export async function inboundAttachmentLimitReasonFromRaw(raw: ArrayBuffer): Promise<string | null> {
	return (await parseAndCheckInboundAttachments(raw)).rejectReason;
}
