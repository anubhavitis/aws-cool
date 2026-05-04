import type { TopologyGraph } from "../domain/topology";

export async function fetchProfiles() {
  const data = await requestJson<{ profiles: string[] }>("/api/profiles");
  return data.profiles;
}

export async function fetchTopology(profile: string, region: string) {
  const params = new URLSearchParams({ profile, region });
  return requestJson<TopologyGraph>(`/api/topology?${params.toString()}`);
}

async function requestJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(typeof data.message === "string" ? data.message : "Request failed");
  }

  return data as T;
}

