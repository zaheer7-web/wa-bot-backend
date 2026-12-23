const express = require("express");
const cors = require("cors");
const pino = require("pino");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion
} = require("@whiskeysockets/baileys");

const app = express();
app.use(cors());
app.use(express.json());

const sessions = new Map();

async function startBot(phone) {
  const cleanPhone = String(phone).replace(/[^0-9]/g, "");
  const authDir = `./sessions/${cleanPhone}`;
  const { state, saveCreds } = await useMultiFileAuthState(authDir);
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({
    version,
    logger: pino({ level: "silent" }),
    auth: state,
    printQRInTerminal: false
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", (update) => {
    const { connection, lastDisconnect } = update;
    if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code !== DisconnectReason.loggedOut) {
        startBot(cleanPhone);
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages }) => {
    const msg = messages[0];
    if (!msg?.message || msg.key.fromMe) return;

    const text =
      msg.message.conversation ||
      msg.message.extendedTextMessage?.text ||
      "";

    if (text.trim().toLowerCase() === ".ping") {
      await sock.sendMessage(msg.key.remoteJid, {
        text: "Bot 24/7 online hai!"
      });
    }
  });

  sessions.set(cleanPhone, sock);
  return sock;
}

app.get("/", (req, res) => {
  res.json({ status: "ok", message: "WhatsApp Pairing Backend Running" });
});

app.post("/pair", async (req, res) => {
  try {
    const cleanPhone = String(req.body?.number || "").replace(/[^0-9]/g, "");
    if (cleanPhone.length < 10) {
      return res.status(400).json({ error: "Sahi country code ke sath number dein (e.g. 923001234567)" });
    }

    const sock = await startBot(cleanPhone);

    await new Promise((r) => setTimeout(r, 2500));
    const code = await sock.requestPairingCode(cleanPhone);

    res.json({ number: cleanPhone, pairingCode: code });
  } catch (err) {
    res.status(500).json({ error: "Pairing code nahi ban saka", details: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Server running on ${PORT}`));
