import axios from "axios";
import { env } from "../env.js";
import logger from "../logger.js";

export type SmsConfig = {
  authKey?: string;
  otpTemplateId?: string;
};

// Msg91 transactional SMS
export const smsService = {
  async send(phone: string, message: string, config?: SmsConfig): Promise<string> {
    const mobileNo = phone.replace(/\D/g, "");
    const mobile = mobileNo.startsWith("91") ? mobileNo : `91${mobileNo}`;
    const authKey = config?.authKey || env.MSG91_AUTH_KEY;
    const templateId = config?.otpTemplateId || env.MSG91_OTP_TEMPLATE_ID;

    const res = await axios.post(
      "https://api.msg91.com/api/v5/flow/",
      {
        template_id: templateId,
        short_url: "0",
        realTimeResponse: "1",
        recipients: [{ mobiles: mobile, message }],
      },
      {
        headers: {
          authkey: authKey ?? "",
          "Content-Type": "application/json",
        },
      }
    );

    const msgId = (res.data?.request_id as string) ?? `msg91-${Date.now()}`;
    logger.debug({ mobile, msgId }, "SMS sent via Msg91");
    return msgId;
  },

  async sendOtp(phone: string, otp: string, config?: SmsConfig): Promise<string> {
    const mobile = phone.replace(/\D/g, "");
    const authKey = config?.authKey || env.MSG91_AUTH_KEY;
    const templateId = config?.otpTemplateId || env.MSG91_OTP_TEMPLATE_ID;
    const res = await axios.post(
      `https://api.msg91.com/api/v5/otp?template_id=${templateId}&mobile=91${mobile}&otp=${otp}`,
      {},
      { headers: { authkey: authKey ?? "" } }
    );
    return res.data?.request_id ?? "";
  },
};
