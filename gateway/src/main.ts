import { buildServer } from "./server.js";
import { lidarr } from "./lidarr.js";
import { slskd } from "./slskd.js";

const token = process.env.SOM_GATEWAY_TOKEN;
if (!token) throw new Error("SOM_GATEWAY_TOKEN obrigatorio");

async function notifyNavidrome(): Promise<void> {
  const base = process.env.NAVIDROME_INTERNAL_URL ?? "http://navidrome:4533";
  const user = process.env.NAVIDROME_USER;
  const password = process.env.NAVIDROME_PASSWORD;
  if (!user || !password) return;
  const query = new URLSearchParams({ u: user, p: password, v: "1.16.1", c: "som-gateway", f: "json" });
  await fetch(`${base}/rest/startScan.view?${query}`).catch(() => undefined);
}

const app = buildServer({ lidarr, slskd, token, notifyNavidrome });
app.listen({ port: 8787, host: "0.0.0.0" }).catch((error) => {
  console.error(error);
  process.exit(1);
});
