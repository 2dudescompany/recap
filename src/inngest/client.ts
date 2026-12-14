import { Inngest } from "inngest";

const eventKey = process.env.INNGEST_EVENT_KEY?.trim() || undefined;
const signingKey = process.env.INNGEST_SIGNING_KEY?.trim() || undefined;
const useLocalDev =
  !eventKey &&
  (process.env.NODE_ENV === "development" ||
    Boolean(process.env.INNGEST_DEV?.trim()));

const devServerUrl =
  process.env.INNGEST_DEV?.trim() ||
  process.env.INNGEST_BASE_URL?.trim() ||
  "http://127.0.0.1:8288";

export const inngest = new Inngest({
  id: "meet-ai",
  ...(eventKey ? { eventKey } : {}),
  ...(signingKey ? { signingKey } : {}),
  ...(useLocalDev
    ? {
        isDev: true,
        baseUrl: devServerUrl,
      }
    : {}),
});
