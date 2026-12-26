import { SetMetadata } from "@nestjs/common";
export const PLATFORM_SESSION_ROUTE = "platform_session_route";
/** Explicitly permits staff-scoped sessions on this controller/handler. */
export const PlatformSession = () => SetMetadata(PLATFORM_SESSION_ROUTE, true);
