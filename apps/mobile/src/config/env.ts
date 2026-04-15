export const API_ORIGIN = process.env.EXPO_PUBLIC_API_ORIGIN ?? "";

export const PUSH_PROJECT_ID = process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? "";

export const IS_API_CONFIGURED = API_ORIGIN.trim().length > 0;
