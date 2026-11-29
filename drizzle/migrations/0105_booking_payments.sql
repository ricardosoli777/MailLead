CREATE TABLE `booking_payments` (
	`booking_id` text PRIMARY KEY NOT NULL,
	`provider` text NOT NULL,
	`provider_id` text,
	`amount` integer NOT NULL,
	`currency` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`expires_at` integer NOT NULL,
	`confirmation_token` text NOT NULL,
	`approval` integer DEFAULT false NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `booking_payments_provider_id_idx` ON `booking_payments` (`provider`,`provider_id`);--> statement-breakpoint
CREATE INDEX `booking_payments_status_expires_idx` ON `booking_payments` (`status`,`expires_at`);
