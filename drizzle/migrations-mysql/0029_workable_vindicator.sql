CREATE TABLE `booking_payments` (
	`booking_id` varchar(191) NOT NULL,
	`provider` varchar(64) NOT NULL,
	`provider_id` varchar(191),
	`amount` bigint NOT NULL,
	`currency` longtext NOT NULL,
	`status` varchar(64) NOT NULL DEFAULT 'pending',
	`expires_at` bigint NOT NULL,
	`confirmation_token` longtext NOT NULL,
	`approval` boolean NOT NULL DEFAULT false,
	`error` longtext NOT NULL DEFAULT (''),
	`created_at` bigint NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `booking_payments_booking_id` PRIMARY KEY(`booking_id`),
	CONSTRAINT `booking_payments_provider_id_idx` UNIQUE(`provider`,`provider_id`)
);
--> statement-breakpoint
ALTER TABLE `booking_payments` ADD CONSTRAINT `booking_payments_booking_id_bookings_id_fk` FOREIGN KEY (`booking_id`) REFERENCES `bookings`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `booking_payments_status_expires_idx` ON `booking_payments` (`status`,`expires_at`);