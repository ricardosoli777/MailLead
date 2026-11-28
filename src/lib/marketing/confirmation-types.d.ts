/** What the owner writes in the double opt-in message. */
export type ConfirmationText = { subject: string; message: string; button: string };

export type ConfirmationKind = "booking" | "form" | "list";

export type ConfirmationRef = [kind: ConfirmationKind, id: string];

/** One item's own message: the AI's draft waits until the owner approves it. */
export type ConfirmationEntry = { name: string; about: string; draft: ConfirmationText | null; approved: ConfirmationText | null };

export type ConfirmationItem = ConfirmationEntry & { kind: ConfirmationKind; id: string };
