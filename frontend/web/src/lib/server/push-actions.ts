"use server";

import { mutations, ok } from "@smarthost/api-client";
import { pushDeviceSchema, pushEndpointSchema } from "@smarthost/schemas";
import type { ActionResult } from "@smarthost/types";
import { z } from "zod";
import { guardedAction } from "./action";
import { pushConfig, sendToDevice } from "./push";
import { forgetPushDevice, rememberPushDevice } from "./push-device";

const anyone = () => true;

/** What the bell needs to know: the key to subscribe with (null = push is off on this server) and whether this browser is on. */
export async function getPushSetupAction(input: unknown): Promise<ActionResult<{ publicKey: string | null; registered: boolean }>> {
  type Setup = { publicKey: string | null; registered: boolean };
  return guardedAction({ capability: anyone, schema: z.object({ endpoint: z.string().max(1000).nullable() }), input }, async ({ supabase }, _raw, { endpoint }): Promise<ActionResult<Setup>> => {
    const publicKey = pushConfig()?.publicKey ?? null;
    if (!publicKey || !endpoint) return ok({ publicKey, registered: false });
    const { data, error } = await supabase.from("push_subscriptions").select("id").eq("endpoint", endpoint).maybeSingle();
    // table missing (older database): behave as if push is off
    if (error) return ok({ publicKey: null, registered: false });
    return ok({ publicKey, registered: Boolean(data) });
  });
}

export async function savePushDeviceAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return guardedAction({ capability: anyone, schema: pushDeviceSchema, input }, async ({ supabase }, raw, device) => {
    const result = await mutations.savePushDevice(supabase, raw);
    if (!result.ok) return result;
    await rememberPushDevice(result.data.id);
    // shows at once that it works; the device is saved either way
    const config = pushConfig();
    if (config) await sendToDevice(config, device, { title: "Đã bật thông báo Homi", body: "Thông báo mới sẽ hiện trên thiết bị này.", url: "/dashboard", tag: "homi-push-on" });
    return result;
  });
}

export async function removePushDeviceAction(input: unknown): Promise<ActionResult<null>> {
  return guardedAction({ capability: anyone, schema: z.object({ endpoint: pushEndpointSchema }), input }, async ({ supabase }, _raw, { endpoint }) => {
    const result = await mutations.removePushDevice(supabase, endpoint);
    if (result.ok) await forgetPushDevice(supabase);
    return result;
  });
}
