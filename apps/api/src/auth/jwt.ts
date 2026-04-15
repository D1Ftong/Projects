import * as jose from "jose";

function getSecret(): Uint8Array {
  const raw =
    process.env.API_JWT_SECRET ??
    (process.env.NODE_ENV === "production"
      ? ""
      : "dev-nodum-jwt-secret-change-in-production");
  if (!raw) {
    throw new Error("API_JWT_SECRET is required in production");
  }
  return new TextEncoder().encode(raw);
}

export async function signAccessToken(userId: string): Promise<string> {
  const secret = getSecret();
  return new jose.SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(process.env.API_JWT_EXPIRES ?? "7d")
    .sign(secret);
}

export async function verifyAccessToken(
  token: string
): Promise<{ sub: string } | null> {
  try {
    const secret = getSecret();
    const { payload } = await jose.jwtVerify(token, secret, {
      algorithms: ["HS256"]
    });
    const sub = payload.sub;
    if (typeof sub !== "string" || sub.length === 0) return null;
    return { sub };
  } catch {
    return null;
  }
}
