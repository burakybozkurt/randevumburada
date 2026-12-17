import { ENV } from '../config/env.js';

export interface SmsDispatchResult {
  provider: string;
  delivered: boolean;
  demoCode?: string;
}

export interface SmsProvider {
  readonly name: string;
  sendOtp(phoneE164: string, code: string, businessName: string): Promise<SmsDispatchResult>;
}

class MockSmsProvider implements SmsProvider {
  readonly name = 'mock';

  async sendOtp(_phoneE164: string, code: string, _businessName: string): Promise<SmsDispatchResult> {
    // Never log plaintext customer phone numbers in production/server logs.
    return {
      provider: this.name,
      delivered: true,
      demoCode: code,
    };
  }
}

class NetgsmSmsProvider implements SmsProvider {
  readonly name = 'netgsm';

  async sendOtp(phoneE164: string, code: string, businessName: string): Promise<SmsDispatchResult> {
    if (!ENV.NETGSM_USERCODE || !ENV.NETGSM_PASSWORD || !ENV.NETGSM_MSGHEADER) {
      throw new Error('Netgsm SMS ayarları eksik (.env kontrol edin).');
    }
    const localNumber = phoneE164.replace(/^\+90/, '0');
    const message = `${businessName} randevu dogrulama kodunuz: ${code}. Kod 3 dakika gecerlidir.`;

    const body = new URLSearchParams({
      usercode: ENV.NETGSM_USERCODE,
      password: ENV.NETGSM_PASSWORD,
      gsmno: localNumber,
      message,
      msgheader: ENV.NETGSM_MSGHEADER,
    });

    const resp = await fetch('https://api.netgsm.com.tr/sms/send/get', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    const text = (await resp.text()).trim();
    if (!resp.ok || (!text.startsWith('00') && !text.startsWith('01') && !text.startsWith('02'))) {
      throw new Error('SMS gönderimi sırasında sağlayıcı hatası oluştu.');
    }
    return { provider: this.name, delivered: true };
  }
}

class IletiMerkeziSmsProvider implements SmsProvider {
  readonly name = 'iletimerkezi';

  async sendOtp(phoneE164: string, code: string, businessName: string): Promise<SmsDispatchResult> {
    if (!ENV.ILETIMERKEZI_API_KEY || !ENV.ILETIMERKEZI_API_HASH || !ENV.ILETIMERKEZI_SENDER) {
      throw new Error('İleti Merkezi SMS ayarları eksik (.env kontrol edin).');
    }
    const number = phoneE164.replace(/^\+/, '');
    const payload = {
      request: {
        authentication: {
          key: ENV.ILETIMERKEZI_API_KEY,
          hash: ENV.ILETIMERKEZI_API_HASH,
        },
        order: {
          sender: ENV.ILETIMERKEZI_SENDER,
          sendDateTime: [],
          iys: '0',
          iysList: 'BIREYSEL',
          message: {
            text: `${businessName} dogrulama kodunuz: ${code}. 3 dakika gecerlidir.`,
            receipents: { number: [number] },
          },
        },
      },
    };
    const resp = await fetch('https://api.iletimerkezi.com/v1/send-sms/json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      throw new Error('İleti Merkezi SMS gönderimi başarısız oldu.');
    }
    return { provider: this.name, delivered: true };
  }
}

class TwilioSmsProvider implements SmsProvider {
  readonly name = 'twilio';

  async sendOtp(phoneE164: string, code: string, businessName: string): Promise<SmsDispatchResult> {
    if (!ENV.TWILIO_ACCOUNT_SID || !ENV.TWILIO_AUTH_TOKEN || !ENV.TWILIO_FROM_NUMBER) {
      throw new Error('Twilio SMS ayarları eksik (.env kontrol edin).');
    }
    const auth = Buffer.from(`${ENV.TWILIO_ACCOUNT_SID}:${ENV.TWILIO_AUTH_TOKEN}`).toString('base64');
    const body = new URLSearchParams({
      To: phoneE164,
      From: ENV.TWILIO_FROM_NUMBER,
      Body: `${businessName} doğrulama kodunuz: ${code}. 3 dakika geçerlidir.`,
    });
    const resp = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(ENV.TWILIO_ACCOUNT_SID)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      }
    );
    if (!resp.ok) {
      throw new Error('Twilio SMS gönderimi başarısız oldu.');
    }
    return { provider: this.name, delivered: true };
  }
}

export function getSmsProvider(): SmsProvider {
  switch (ENV.SMS_PROVIDER) {
    case 'netgsm':
      return new NetgsmSmsProvider();
    case 'iletimerkezi':
      return new IletiMerkeziSmsProvider();
    case 'twilio':
      return new TwilioSmsProvider();
    default:
      return new MockSmsProvider();
  }
}
