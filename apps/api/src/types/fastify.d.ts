import "fastify";

declare module "fastify" {
  interface FastifyRequest {
    /** Устанавливается после успешной проверки Bearer JWT */
    userId?: string;
  }
}
