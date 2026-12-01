import http from "node:http";
import app from "./app.js";
import { connectDB } from "./config/db.js";
import { env } from "./config/env.js";
import Conversation from "./models/Conversation.js";
import LoginChallenge from "./models/LoginChallenge.js";
import { initSocket } from "./sockets/index.js";
import { isValidTotpEncryptionKey } from "./utils/totp.js";

if (!env.totpEncryptionKey) {
  console.warn(
    "TOTP_ENCRYPTION_KEY is not configured; authenticator 2FA setup is unavailable.",
  );
} else if (!isValidTotpEncryptionKey(env.totpEncryptionKey)) {
  console.error(
    "TOTP_ENCRYPTION_KEY must be a valid Base64-encoded 32-byte key; authenticator 2FA setup is unavailable.",
  );
}

await connectDB();
await Conversation.createIndexes();
await LoginChallenge.createIndexes();
const httpServer = http.createServer(app);
const io = initSocket(httpServer);
app.set("io", io);
httpServer.listen(env.port, () => {
  console.log(`NexTalk server listening on port ${env.port}`);
});
