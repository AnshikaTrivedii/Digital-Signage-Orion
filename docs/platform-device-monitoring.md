# Staff fleet monitoring

`GET /api/platform/devices` is a read-only view of devices across all organizations, including devices that are not paired or have no organization. It is available to active SUPER_ADMIN, PLATFORM_ADMIN, SALES and SUPPORT users and accepts staff-scoped sessions. Customer accounts cannot call it, regardless of organization headers. There are no device mutations in this controller.

Query parameters:

- `organizationId`: an organization ID, omitted for all organizations, or `unassigned` for devices without an organization.
- `status`: all (default), online, offline, warning, or unpaired.
- `q`: case-insensitive search of device name, organization name/slug, location, IP or player version; maximum 100 characters.
- `page`: 1-based, maximum 10000. `pageSize`: 1–100, default 50.

The response contains `items`, the filtered `total`, `page`, `pageSize`, organization filter options, global fleet `summary` counts, and `updatedAt`. Summary counts always describe the whole fleet rather than the selected filter. Records are ordered by name and ID for stable pagination. The reads use one repeatable-read transaction and the same captured time for the count predicates and per-device presence calculation.

Paired devices with an organization use the same three-minute heartbeat lease and stored ONLINE/OFFLINE/WARNING state as the customer dashboard. Stale or missing heartbeats cannot appear online. Devices awaiting pairing or without an organization are classified as unpaired, separate from offline counts. The existing presence resolver now accepts an optional fixed time; its default behavior for all existing callers is unchanged.

Only explicit monitoring fields are selected: organization identity, location/IP, player/Android version and model, last heartbeat, CPU/RAM/temperature, network/playback status and assignment/current content. Device tokens, pairing secrets/codes and signed screenshot URLs are excluded. No schema migration or customer/player protocol change is required.

The standalone portal's `/platform/devices` page offers organization/status filters, search, pagination, manual refresh and optional 30-second polling. Hidden tabs do not poll, overlapping polls are skipped, obsolete filter requests are aborted, and failed refreshes retain the last successful matching readings with an error indication. The BFF allowlist forwards only GET for this resource; it does not expose customer device commands.

Deploy this API revision on the existing Render dev service before deploying the portal update to Netlify. Until then, the new page will show an API error if the hosted service does not yet have the route. Existing customer and Android endpoints remain on their current paths.
