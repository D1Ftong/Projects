/**
 * SMS Service - Integration with SMS.ru
 * Documentation: https://sms.ru/api
 */

// SMS.ru API credentials from environment
const SMSRU_API_ID = process.env.SMSRU_API_ID;
const SMSRU_API_KEY = process.env.SMSRU_API_KEY;
const SMSRU_SENDER = process.env.SMSRU_SENDER || "";

// Check if SMS is configured
export function isSmsConfigured(): boolean {
  return !!(SMSRU_API_ID || SMSRU_API_KEY);
}

/**
 * Send SMS via SMS.ru
 * @param phone - Phone number (format: 79991234567 or +79991234567)
 * @param message - Message text
 * @returns Promise with result
 */
export async function sendSms(
  phone: string,
  message: string
): Promise<{ success: boolean; smsId?: string; error?: string }> {
  // If not configured, log and return mock success (for development)
  if (!isSmsConfigured()) {
    console.log(`[SMS MOCK] To: ${phone}, Message: ${message}`);
    return { success: true, smsId: "mock" };
  }

  try {
    // Clean phone number (remove + and non-digits)
    const cleanPhone = phone.replace(/\D/g, "");

    // Build API URL
    const params = new URLSearchParams();
    if (SMSRU_API_KEY) {
      params.append("api_id", SMSRU_API_KEY);
    } else if (SMSRU_API_ID) {
      params.append("api_id", SMSRU_API_ID);
    }
    params.append("to", cleanPhone);
    params.append("msg", message);
    params.append("json", "1");

    if (SMSRU_SENDER) {
      params.append("from", SMSRU_SENDER);
    }

    const url = `https://sms.ru/sms/send?${params.toString()}`;

    const response = await fetch(url, {
      method: "GET",
      headers: {
        Accept: "application/json"
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const data = (await response.json()) as {
      status: string;
      status_code: number;
      sms?: Record<
        string,
        { status: string; status_code: number; sms_id?: string }
      >;
      balance?: number;
    };

    // Check overall status
    if (data.status !== "OK") {
      return {
        success: false,
        error: `SMS.ru error: ${data.status_code}`
      };
    }

    // Check individual SMS status
    const smsData = data.sms?.[cleanPhone];
    if (!smsData || smsData.status !== "OK") {
      return {
        success: false,
        error: `SMS failed: ${smsData?.status_code || "unknown"}`
      };
    }

    console.log(
      `SMS sent to ${phone}, ID: ${smsData.sms_id}, Balance: ${data.balance}`
    );

    return {
      success: true,
      smsId: smsData.sms_id
    };
  } catch (error) {
    console.error("SMS send failed:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error"
    };
  }
}

/**
 * Send verification code via SMS
 * @param phone - Phone number
 * @param code - 6-digit verification code
 */
export async function sendVerificationCode(
  phone: string,
  code: string
): Promise<{ success: boolean; error?: string }> {
  const message = `Ваш код подтверждения Nodum: ${code}`;
  const result = await sendSms(phone, message);
  return { success: result.success, error: result.error };
}

/**
 * Check SMS.ru balance
 * @returns Balance in rubles or null if error
 */
export async function checkBalance(): Promise<number | null> {
  if (!isSmsConfigured()) {
    return null;
  }

  try {
    const params = new URLSearchParams();
    if (SMSRU_API_KEY) {
      params.append("api_id", SMSRU_API_KEY);
    } else if (SMSRU_API_ID) {
      params.append("api_id", SMSRU_API_ID);
    }
    params.append("json", "1");

    const url = `https://sms.ru/my/balance?${params.toString()}`;

    const response = await fetch(url);
    const data = (await response.json()) as {
      status: string;
      balance?: number;
    };

    if (data.status === "OK" && typeof data.balance === "number") {
      return data.balance;
    }

    return null;
  } catch (error) {
    console.error("Balance check failed:", error);
    return null;
  }
}
