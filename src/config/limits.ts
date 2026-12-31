// Every rate limit of the API, wired in src/config/redis.ts: the public
// endpoint's and the kernel's.
export * from "../core/accounts/accounts.limits";
export * from "../core/organisations/organisations.limits";
export * from "../core/shared/ip.limits";
export * from "../modules/attachments/attachments.limits";
export * from "../modules/documents/documents.limits";
export * from "../modules/intake/intake.limits";
export * from "../modules/notifications/notifications.limits";
