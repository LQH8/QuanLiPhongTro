import { z } from "zod";

/** Push services browsers use. The server POSTs to this address, so nothing else is accepted (same rule in the DB). */
const PUSH_ENDPOINT = /^https:\/\/(fcm\.googleapis\.com|jmt17\.google\.com|([a-z0-9-]+\.)+(push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com))\/[!-~]+$/;

export const pushEndpointSchema = z.string().max(1000).regex(PUSH_ENDPOINT, "Trình duyệt này chưa được hỗ trợ");

/** Token of the installed mobile app (Expo push service). */
export const expoPushTokenSchema = z.string().regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$/);

export const pushDeviceSchema = z.object({
  endpoint: pushEndpointSchema,
  p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}=?$/),
  auth: z.string().regex(/^[A-Za-z0-9_-]{22}(==)?$/),
});
export type PushDeviceInput = z.input<typeof pushDeviceSchema>;
