import type { FastifyInstance } from "fastify";

export async function startApp(app: FastifyInstance, port: number) {
  await app.listen({ port, host: "0.0.0.0" });
  return app;
}
