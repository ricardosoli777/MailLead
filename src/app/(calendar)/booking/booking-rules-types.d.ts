import type { BookingRules } from "@/lib/booking/rules-types";

export type BookingRulesCardProps = { rules: BookingRules; onChange: (rules: BookingRules) => void };
