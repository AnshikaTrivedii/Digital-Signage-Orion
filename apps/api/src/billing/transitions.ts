import { BadRequestException } from "@nestjs/common";
import { SubscriptionState } from "@prisma/client";
const transitions: Record<SubscriptionState, SubscriptionState[]> = {
  INCOMPLETE: ["TRIALING", "ACTIVE", "CANCELED"],
  TRIALING: ["ACTIVE", "PAST_DUE", "UNPAID", "CANCELED"],
  ACTIVE: ["PAST_DUE", "UNPAID", "CANCELED"],
  PAST_DUE: ["ACTIVE", "UNPAID", "CANCELED"],
  UNPAID: ["ACTIVE", "CANCELED"],
  CANCELED: [],
};
export function assertManualTransition(
  from: SubscriptionState,
  to: SubscriptionState,
) {
  if (from !== to && !transitions[from].includes(to))
    throw new BadRequestException(
      `Cannot change subscription from ${from} to ${to}`,
    );
}
