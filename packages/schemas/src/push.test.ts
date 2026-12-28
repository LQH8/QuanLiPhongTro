import { describe, expect, it } from "vitest";
import { pushEndpointSchema } from "./push";

describe("pushEndpointSchema", () => {
  it.each(["https://fcm.googleapis.com/fcm/send/a:b", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-sg2p.notify.windows.com/w/?token=a%2b"])("accepts %s", (url) => {
    expect(pushEndpointSchema.safeParse(url).success).toBe(true);
  });
  it.each(["http://fcm.googleapis.com/x", "https://169.254.169.254/x", "https://localhost/x", "https://fcm.googleapis.com.evil.test/x", "https://fcm.googleapis.com@evil.test/x", "https://fcm.googleapis.com:8443/x", "https://evilpush.apple.com/x", "https://fcm.googleapis.com/a b"])("refuses %s", (url) => {
    expect(pushEndpointSchema.safeParse(url).success).toBe(false);
  });
});
