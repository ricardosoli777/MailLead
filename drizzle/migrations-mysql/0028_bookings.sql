CREATE TABLE `booking_messages` (
	`key` varchar(191) NOT NULL,
	`booking_id` varchar(191) NOT NULL,
	`status` varchar(64) NOT NULL DEFAULT 'claimed',
	`error` longtext NOT NULL DEFAULT (''),
	`created_at` bigint NOT NULL,
	CONSTRAINT `booking_messages_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
CREATE TABLE `bookings` (
	`id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`event_id` longtext NOT NULL,
	`event_name` longtext NOT NULL,
	`guest_name` longtext NOT NULL,
	`guest_email` longtext NOT NULL,
	`guest_emails` longtext NOT NULL DEFAULT ('[]'),
	`phone` longtext NOT NULL DEFAULT (''),
	`details` longtext NOT NULL DEFAULT (''),
	`location` longtext NOT NULL DEFAULT (''),
	`starts_at` bigint NOT NULL,
	`ends_at` bigint NOT NULL,
	`time_zone` longtext NOT NULL,
	`status` varchar(64) NOT NULL DEFAULT 'confirmed',
	`calendar_ids` longtext NOT NULL DEFAULT ('[]'),
	`token_hash` varchar(191) NOT NULL,
	`locale` longtext NOT NULL DEFAULT ('en'),
	`cancel_reason` longtext NOT NULL DEFAULT (''),
	`changes` bigint NOT NULL DEFAULT 0,
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `bookings_id` PRIMARY KEY(`id`),
	CONSTRAINT `bookings_token_idx` UNIQUE(`token_hash`)
);
--> statement-breakpoint
ALTER TABLE `booking_messages` ADD CONSTRAINT `booking_messages_booking_id_bookings_id_fk` FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `bookings` ADD CONSTRAINT `bookings_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `bookings_user_starts_idx` ON `bookings` (`user_id`,`starts_at`);--> statement-breakpoint
CREATE INDEX `bookings_status_starts_idx` ON `bookings` (`status`,`starts_at`);