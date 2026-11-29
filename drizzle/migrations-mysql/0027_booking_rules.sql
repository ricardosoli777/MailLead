CREATE TABLE `booking_rules` (
	`key` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`value` longtext NOT NULL DEFAULT ('{}'),
	`updated_at` bigint NOT NULL,
	CONSTRAINT `booking_rules_key` PRIMARY KEY(`key`)
);
--> statement-breakpoint
ALTER TABLE `booking_rules` ADD CONSTRAINT `booking_rules_user_id_users_id_fk` FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade ON UPDATE no action;
