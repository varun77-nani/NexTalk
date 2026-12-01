import { env } from "./env.js";

export const corsOptions = {
  origin: env.clientUrls,
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "X-File-Name", "X-Profile-Username"],
};
