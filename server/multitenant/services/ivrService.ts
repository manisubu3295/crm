import axios from "axios";
import { env } from "../env.js";
import logger from "../logger.js";

export type IvrConfig = {
  apiKey?: string;
  apiToken?: string;
  sid?: string;
  callerId?: string;
  subdomain?: string;
};

// Exotel IVR — outbound call
export const ivrService = {
  async initiateCall(phone: string, appId: string, config?: IvrConfig): Promise<string> {
    const mobile = phone.replace(/\D/g, "");
    const toNumber = mobile.startsWith("0") ? mobile : `0${mobile}`;

    const apiKey = config?.apiKey || env.EXOTEL_API_KEY;
    const apiToken = config?.apiToken || env.EXOTEL_API_TOKEN;
    const subdomain = config?.subdomain || env.EXOTEL_SUBDOMAIN;
    const sid = config?.sid || env.EXOTEL_SID;
    const callerId = config?.callerId || env.EXOTEL_CALLER_ID;

    const url = `https://${apiKey}:${apiToken}@${subdomain}/v1/Accounts/${sid}/Calls/connect.json`;

    const params = new URLSearchParams({
      From: toNumber,
      To: callerId ?? "",
      CallerId: callerId ?? "",
      Url: `http://my.exotel.com/${sid}/exoml/start_voice/${appId}`,
      StatusCallback: `${process.env.APP_PUBLIC_URL ?? ""}/api/webhooks/exotel/status`,
      StatusCallbackContentType: "application/json",
    });

    const res = await axios.post(url, params, {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });

    const callSid = res.data?.Call?.Sid as string;
    logger.debug({ phone, callSid }, "IVR call initiated via Exotel");
    return callSid;
  },
};
