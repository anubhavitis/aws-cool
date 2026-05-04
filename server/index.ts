import express from "express";
import { buildTopologyGraph } from "../src/domain/normalize";
import { defaultRegion } from "../src/domain/regions";
import { fetchAwsInventory } from "./aws/inventory";
import { listAwsProfiles } from "./aws/profiles";

const app = express();
const port = Number(process.env.PORT ?? 4173);

app.get("/api/profiles", async (_request, response, next) => {
  try {
    response.json({ profiles: await listAwsProfiles() });
  } catch (error) {
    next(error);
  }
});

app.get("/api/topology", async (request, response, next) => {
  try {
    const profile = String(request.query.profile || "default");
    const region = String(request.query.region || defaultRegion);
    const inventory = await fetchAwsInventory({ profile, region });
    response.json(buildTopologyGraph(inventory));
  } catch (error) {
    next(error);
  }
});

app.use((error: unknown, _request: express.Request, response: express.Response, _next: express.NextFunction) => {
  const message = error instanceof Error ? error.message : "Unknown server error";
  response.status(500).json({ message });
});

app.listen(port, () => {
  console.log(`AWS visualizer API listening on http://localhost:${port}`);
});

