import { execFile } from "node:child_process";
import { request as httpsRequest } from "node:https";
import { promisify } from "node:util";
import type {
  AwsEksCluster,
  AwsInventoryWarning,
  AwsKubernetesNode,
  AwsKubernetesWorkload
} from "../../src/domain/aws-types";

const execFileAsync = promisify(execFile);
const kubectlTimeoutMs = 15_000;
const kubectlMaxBuffer = 8 * 1024 * 1024;

type KubeList<T> = {
  metadata?: {
    continue?: string;
  };
  items?: T[];
};

type KubernetesAuthInput = {
  profile: string;
  region: string;
};

type EksTokenResponse = {
  status?: {
    token?: string;
  };
};

type KubeNode = {
  metadata?: {
    name?: string;
    labels?: Record<string, string>;
  };
  spec?: {
    providerID?: string;
  };
  status?: {
    conditions?: Array<{ type?: string; status?: string }>;
  };
};

type KubePod = {
  metadata?: {
    name?: string;
    namespace?: string;
    labels?: Record<string, string>;
    ownerReferences?: Array<{ kind?: string; name?: string; controller?: boolean }>;
  };
  spec?: {
    nodeName?: string;
    containers?: Array<{ image?: string }>;
  };
};

type KubeWorkloadResource = {
  kind?: string;
  metadata?: {
    name?: string;
    namespace?: string;
  };
  spec?: {
    replicas?: number;
    selector?: {
      matchLabels?: Record<string, string>;
    };
    template?: {
      spec?: {
        containers?: Array<{ image?: string }>;
      };
    };
  };
  status?: {
    readyReplicas?: number;
    numberReady?: number;
    desiredNumberScheduled?: number;
  };
};

const run = execFileAsync;

export async function fetchKubernetesInventory(
  clusters: AwsEksCluster[],
  warnings: AwsInventoryWarning[],
  auth: KubernetesAuthInput
) {
  let contextsPromise: Promise<string[]> | undefined;
  const getContexts = () => {
    contextsPromise ??= fetchKubectlContexts(warnings);
    return contextsPromise;
  };

  const clusterInventories = await Promise.all(
    clusters.map(async (cluster) => {
      const directInventory = await fetchEksApiInventory(cluster, auth, warnings);
      if (directInventory) return directInventory;

      const contexts = await getContexts();
      const context = matchClusterContext(cluster, contexts);
      if (!cluster.name || !context) {
        if (cluster.name) {
          warnings.push({
            id: `kubectl-context:${cluster.name}`,
            severity: "info",
            message: `Could not access Kubernetes details for ${cluster.name}.`,
            detail: "No EKS API access succeeded and no matching kubectl context was found."
          });
        }
        return { kubernetesNodes: [], kubernetesWorkloads: [] };
      }

      const [nodes, pods, workloadResources] = await Promise.all([
        kubectlJson<KubeList<KubeNode>>(context, ["get", "nodes", "-o", "json"], warnings, `Kubernetes nodes for ${cluster.name}`),
        kubectlJson<KubeList<KubePod>>(context, ["get", "pods", "-A", "-o", "json"], warnings, `Kubernetes pods for ${cluster.name}`),
        kubectlJson<KubeList<KubeWorkloadResource>>(
          context,
          ["get", "deployments,statefulsets,daemonsets", "-A", "-o", "json"],
          warnings,
          `Kubernetes workloads for ${cluster.name}`
        )
      ]);

      const kubernetesNodes = normalizeKubernetesNodes(cluster.name, nodes.items ?? [], pods.items ?? []);
      const kubernetesWorkloads = normalizeKubernetesWorkloads(cluster.name, workloadResources.items ?? [], pods.items ?? []);
      return { kubernetesNodes, kubernetesWorkloads };
    })
  );

  return {
    kubernetesNodes: clusterInventories.flatMap((inventory) => inventory.kubernetesNodes),
    kubernetesWorkloads: clusterInventories.flatMap((inventory) => inventory.kubernetesWorkloads)
  };
}

async function fetchEksApiInventory(cluster: AwsEksCluster, auth: KubernetesAuthInput, warnings: AwsInventoryWarning[]) {
  if (!cluster.name || !cluster.endpoint) return undefined;

  const token = await fetchEksToken(cluster.name, auth, warnings);
  if (!token) return undefined;

  try {
    const [nodes, pods, deployments, statefulSets, daemonSets] = await Promise.all([
      kubeApiList<KubeNode>(cluster, token, "/api/v1/nodes"),
      kubeApiList<KubePod>(cluster, token, "/api/v1/pods"),
      kubeApiList<KubeWorkloadResource>(cluster, token, "/apis/apps/v1/deployments", "Deployment"),
      kubeApiList<KubeWorkloadResource>(cluster, token, "/apis/apps/v1/statefulsets", "StatefulSet"),
      kubeApiList<KubeWorkloadResource>(cluster, token, "/apis/apps/v1/daemonsets", "DaemonSet")
    ]);

    return {
      kubernetesNodes: normalizeKubernetesNodes(cluster.name, nodes.items ?? [], pods.items ?? []),
      kubernetesWorkloads: normalizeKubernetesWorkloads(
        cluster.name,
        [...(deployments.items ?? []), ...(statefulSets.items ?? []), ...(daemonSets.items ?? [])],
        pods.items ?? []
      )
    };
  } catch (error) {
    warnings.push({
      id: `eks-api:${cluster.name}`,
      severity: "info",
      message: `Could not fetch Kubernetes API details for ${cluster.name}.`,
      detail: error instanceof Error ? error.message : String(error)
    });
    return undefined;
  }
}

async function fetchEksToken(clusterName: string, auth: KubernetesAuthInput, warnings: AwsInventoryWarning[]) {
  try {
    const { stdout } = await run(
      "aws",
      ["eks", "get-token", "--cluster-name", clusterName, "--region", auth.region, "--profile", auth.profile, "--output", "json"],
      {
        timeout: kubectlTimeoutMs,
        maxBuffer: kubectlMaxBuffer
      }
    );
    const token = (JSON.parse(stdout) as EksTokenResponse).status?.token;
    if (!token) {
      throw new Error("AWS CLI returned no EKS bearer token.");
    }
    return token;
  } catch (error) {
    warnings.push({
      id: `eks-token:${clusterName}`,
      severity: "info",
      message: `Could not create Kubernetes token for ${clusterName}.`,
      detail: error instanceof Error ? error.message : String(error)
    });
    return undefined;
  }
}

async function kubeApiList<T>(cluster: AwsEksCluster, token: string, path: string, fallbackKind?: string): Promise<KubeList<T>> {
  const items: T[] = [];
  let continueToken: string | undefined;

  do {
    const nextPath = continueToken ? `${path}?continue=${encodeURIComponent(continueToken)}` : path;
    const response = await kubeApiJson<KubeList<T>>(cluster, token, nextPath);
    items.push(...tagKubernetesKind(response.items ?? [], fallbackKind));
    continueToken = response.metadata?.continue;
  } while (continueToken);

  return { items };
}

function kubeApiJson<T>(cluster: AwsEksCluster, token: string, path: string): Promise<T> {
  return new Promise((resolve, reject) => {
    if (!cluster.endpoint) {
      reject(new Error("EKS cluster endpoint is missing."));
      return;
    }

    const url = new URL(path, cluster.endpoint);
    const request = httpsRequest(
      url,
      {
        method: "GET",
        headers: {
          accept: "application/json",
          authorization: `Bearer ${token}`
        },
        ca: cluster.certificateAuthority?.data ? Buffer.from(cluster.certificateAuthority.data, "base64").toString("utf8") : undefined
      },
      (response) => {
        const chunks: Buffer[] = [];
        response.on("data", (chunk: Buffer) => chunks.push(chunk));
        response.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          if (!response.statusCode || response.statusCode < 200 || response.statusCode >= 300) {
            reject(new Error(`Kubernetes API ${url.pathname} returned ${response.statusCode ?? "unknown"}: ${text.slice(0, 240)}`));
            return;
          }

          try {
            resolve(JSON.parse(text) as T);
          } catch (error) {
            reject(error);
          }
        });
      }
    );

    request.setTimeout(kubectlTimeoutMs, () => request.destroy(new Error(`Kubernetes API ${url.pathname} timed out.`)));
    request.on("error", reject);
    request.end();
  });
}

async function fetchKubectlContexts(warnings: AwsInventoryWarning[]) {
  try {
    const { stdout } = await run("kubectl", ["config", "get-contexts", "-o", "name"], {
      timeout: kubectlTimeoutMs,
      maxBuffer: kubectlMaxBuffer
    });
    return stdout.split("\n").map((context) => context.trim()).filter(Boolean);
  } catch (error) {
    warnings.push({
      id: "kubectl-contexts",
      severity: "info",
      message: "Could not list kubectl contexts.",
      detail: error instanceof Error ? error.message : String(error)
    });
    return [];
  }
}

async function kubectlJson<T>(context: string, args: string[], warnings: AwsInventoryWarning[], label: string): Promise<T> {
  try {
    const { stdout } = await run("kubectl", ["--context", context, ...args], {
      timeout: kubectlTimeoutMs,
      maxBuffer: kubectlMaxBuffer
    });
    return JSON.parse(stdout) as T;
  } catch (error) {
    warnings.push({
      id: `kubectl:${label.toLowerCase().replaceAll(" ", "-")}`,
      severity: "info",
      message: `Could not fetch ${label}.`,
      detail: error instanceof Error ? error.message : String(error)
    });
    return { items: [] } as T;
  }
}

function matchClusterContext(cluster: AwsEksCluster, contexts: string[]) {
  const clusterName = cluster.name;
  if (!clusterName) return undefined;
  return contexts.find((context) =>
    context === clusterName ||
    context === cluster.arn ||
    context.endsWith(`/cluster/${clusterName}`) ||
    context.endsWith(`:${clusterName}`) ||
    context.includes(clusterName)
  );
}

function normalizeKubernetesNodes(clusterName: string, nodes: KubeNode[], pods: KubePod[]): AwsKubernetesNode[] {
  const podsByNode = countPodsByNode(pods);

  return nodes
    .map((node) => {
      const name = node.metadata?.name;
      if (!name) return undefined;
      const labels = node.metadata?.labels ?? {};
      return {
        clusterName,
        name,
        ready: node.status?.conditions?.some((condition) => condition.type === "Ready" && condition.status === "True") ?? false,
        instanceId: instanceIdFromProvider(node.spec?.providerID),
        instanceType: labels["node.kubernetes.io/instance-type"],
        nodeGroup: labels["eks.amazonaws.com/nodegroup"],
        zone: labels["topology.kubernetes.io/zone"],
        podCount: podsByNode.get(name) ?? 0
      };
    })
    .filter(Boolean) as AwsKubernetesNode[];
}

function normalizeKubernetesWorkloads(
  clusterName: string,
  resources: KubeWorkloadResource[],
  pods: KubePod[]
): AwsKubernetesWorkload[] {
  const seenPods = new Set<KubePod>();
  const workloads: AwsKubernetesWorkload[] = [];

  for (const resource of resources) {
    const name = resource.metadata?.name;
    const namespace = resource.metadata?.namespace ?? "default";
    const kind = resource.kind ?? "Workload";
    if (!name) continue;

    const matchedPods = pods.filter((pod) => pod.metadata?.namespace === namespace && selectorMatches(resource, pod));
    matchedPods.forEach((pod) => seenPods.add(pod));

    workloads.push({
      clusterName,
      namespace,
      kind,
      name,
      desiredReplicas: desiredReplicas(resource),
      readyReplicas: readyReplicas(resource),
      podCount: matchedPods.length,
      nodeNames: unique(compactStrings(matchedPods.map((pod) => pod.spec?.nodeName))),
      images: unique(imagesForResource(resource, matchedPods))
    });
  }

  for (const [key, groupedPods] of groupUnmatchedPods(pods.filter((pod) => !seenPods.has(pod)))) {
    const [namespace, kind, name] = key.split("/");
    workloads.push({
      clusterName,
      namespace,
      kind,
      name,
      podCount: groupedPods.length,
      nodeNames: unique(compactStrings(groupedPods.map((pod) => pod.spec?.nodeName))),
      images: unique(compactStrings(groupedPods.flatMap((pod) => pod.spec?.containers?.map((container) => container.image) ?? [])))
    });
  }

  return workloads;
}

function selectorMatches(resource: KubeWorkloadResource, pod: KubePod) {
  const selector = resource.spec?.selector?.matchLabels ?? {};
  const labels = pod.metadata?.labels ?? {};
  const entries = Object.entries(selector);
  if (entries.length === 0) return false;
  return entries.every(([key, value]) => labels[key] === value);
}

function countPodsByNode(pods: KubePod[]) {
  const counts = new Map<string, number>();
  for (const pod of pods) {
    const nodeName = pod.spec?.nodeName;
    if (!nodeName) continue;
    counts.set(nodeName, (counts.get(nodeName) ?? 0) + 1);
  }
  return counts;
}

function groupUnmatchedPods(pods: KubePod[]) {
  const grouped = new Map<string, KubePod[]>();
  for (const pod of pods) {
    const namespace = pod.metadata?.namespace ?? "default";
    const owner = pod.metadata?.ownerReferences?.find((reference) => reference.controller) ?? pod.metadata?.ownerReferences?.[0];
    const kind = owner?.kind ?? "Pod";
    const name = owner?.name ?? pod.metadata?.name ?? "unknown";
    const key = `${namespace}/${kind}/${name}`;
    const current = grouped.get(key) ?? [];
    current.push(pod);
    grouped.set(key, current);
  }
  return grouped;
}

function imagesForResource(resource: KubeWorkloadResource, pods: KubePod[]) {
  const resourceImages = compactStrings(resource.spec?.template?.spec?.containers?.map((container) => container.image) ?? []);
  if (resourceImages.length > 0) return resourceImages as string[];
  return compactStrings(pods.flatMap((pod) => pod.spec?.containers?.map((container) => container.image) ?? []));
}

function tagKubernetesKind<T>(items: T[], fallbackKind?: string) {
  if (!fallbackKind) return items;
  return items.map((item) => {
    const resource = item as KubeWorkloadResource;
    return { ...(item as object), kind: resource.kind ?? fallbackKind } as T;
  });
}

function desiredReplicas(resource: KubeWorkloadResource) {
  if (typeof resource.status?.desiredNumberScheduled === "number") return resource.status.desiredNumberScheduled;
  return resource.spec?.replicas;
}

function readyReplicas(resource: KubeWorkloadResource) {
  return resource.status?.readyReplicas ?? resource.status?.numberReady;
}

function instanceIdFromProvider(providerId?: string) {
  return providerId?.split("/").at(-1);
}

function unique(values: string[]) {
  return [...new Set(values)];
}

function compactStrings(values: Array<string | undefined>) {
  return values.filter((value): value is string => Boolean(value));
}
