CREATE TABLE `bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`event_id` text NOT NULL,
	`event_name` text NOT NULL,
	`guest_name` text NOT NULL,
	`guest_email` text NOT NULL,
	`guest_emails` text DEFAULT '[]' NOT NULL,
	`phone` text DEFAULT '' NOT NULL,
	`details` text DEFAULT '' NOT NULL,
	`location` text DEFAULT '' NOT NULL,
	`starts_at` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`time_zone` text NOT NULL,
	`status` text DEFAULT 'confirmed' NOT NULL,
	`calendar_ids` text DEFAULT '[]' NOT NULL,
	`token_hash` text NOT NULL,
	`locale` text DEFAULT 'en' NOT NULL,
	`cancel_reason` text DEFAULT '' NOT NULL,
	`changes` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `bookings_user_starts_idx` ON `bookings` (`user_id`,`starts_at`);
--> statement-breakpoint
CREATE UNIQUE INDEX `bookings_token_idx` ON `bookings` (`token_hash`);
--> statement-breakpoint
CREATE INDEX `bookings_status_starts_idx` ON `bookings` (`status`,`starts_at`);
--> statement-breakpoint
CREATE TABLE `booking_messages` (
	`key` text PRIMARY KEY NOT NULL,
	`booking_id` text NOT NULL,
	`status` text DEFAULT 'claimed' NOT NULL,
	`error` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON UPDATE no action ON DELETE cascade
);
