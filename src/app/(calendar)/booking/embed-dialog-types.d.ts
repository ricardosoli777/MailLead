export type EmbedDialogProps = {
	username: string;
	/** Empty embeds the list of meeting types. */
	slug: string;
	title: string;
	onClose: () => void;
};
