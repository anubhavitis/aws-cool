import type { TopologyEdge, TopologyGraph, TopologyNode } from "./topology";

export type TopologyGroupingMode = "grouped" | "expanded";

type GroupTopologyOptions = {
  mode: TopologyGroupingMode;
  workloadThreshold?: number;
};

const defaultWorkloadThreshold = 12;

export function groupTopologyGraph(graph: TopologyGraph, options: GroupTopologyOptions): TopologyGraph {
  if (options.mode === "expanded") return graph;

  const workloadThreshold = options.workloadThreshold ?? defaultWorkloadThreshold;
  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const workloadToNamespace = new Map<string, string>();
  const namespaceNodes = new Map<string, TopologyNode>();
  const namespacesByCluster = new Map<string, TopologyNode[]>();

  for (const cluster of graph.nodes.filter((node) => node.type === "eks-cluster")) {
    const workloads = graph.nodes.filter((node) => node.type === "k8s-workload" && node.parentId === cluster.id);
    if (workloads.length <= workloadThreshold) continue;

    const grouped = groupBy(workloads, namespaceForWorkload);
    const namespaceGroupNodes = [...grouped.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([namespace, namespaceWorkloads]) => {
        const id = namespaceNodeId(cluster.id, namespace);
        const podCount = namespaceWorkloads.reduce((sum, workload) => sum + numberDetail(workload, "Pods"), 0);
        const node: TopologyNode = {
          id,
          type: "k8s-namespace",
          layer: "app",
          label: namespace,
          description: `${namespaceWorkloads.length} workloads / ${podCount} pods`,
          parentId: cluster.id,
          badges: ["namespace", `${namespaceWorkloads.length} workloads`, `${podCount} pods`],
          details: [
            {
              title: "Kubernetes namespace",
              items: [
                { label: "Cluster", value: cluster.label },
                { label: "Namespace", value: namespace },
                { label: "Workloads", value: String(namespaceWorkloads.length) },
                { label: "Pods", value: String(podCount) },
                { label: "Kinds", value: summarizeValues(namespaceWorkloads.map(kindForWorkload)) },
                { label: "Examples", value: summarizeList(namespaceWorkloads.map((workload) => workload.label)) }
              ]
            }
          ]
        };

        namespaceWorkloads.forEach((workload) => workloadToNamespace.set(workload.id, id));
        namespaceNodes.set(id, node);
        return node;
      });

    namespacesByCluster.set(cluster.id, namespaceGroupNodes);
  }

  if (workloadToNamespace.size === 0) return graph;

  const nodes: TopologyNode[] = [];
  for (const node of graph.nodes) {
    if (workloadToNamespace.has(node.id)) continue;
    nodes.push(node);
    if (node.type === "eks-cluster") {
      nodes.push(...(namespacesByCluster.get(node.id) ?? []));
    }
  }

  const edges = new Map<string, TopologyEdge>();
  for (const namespace of namespaceNodes.values()) {
    edges.set(`group:namespace:${namespace.parentId}:${namespace.id}`, {
      id: `group:namespace:${namespace.parentId}:${namespace.id}`,
      source: namespace.parentId!,
      target: namespace.id,
      label: "namespace",
      kind: "app",
      confidence: "observed",
      direction: "source-to-target",
      explanation: `${namespace.label} groups Kubernetes workloads in this EKS cluster.`
    });
  }

  for (const edge of graph.edges) {
    const source = workloadToNamespace.get(edge.source) ?? edge.source;
    const target = workloadToNamespace.get(edge.target) ?? edge.target;
    if (source === target) continue;
    if (nodesById.get(edge.source)?.type === "eks-cluster" && workloadToNamespace.has(edge.target)) continue;

    const grouped = source !== edge.source || target !== edge.target;
    const id = grouped ? `group:${edge.kind}:${source}:${target}:${edge.label}` : edge.id;
    if (edges.has(id)) continue;

    edges.set(id, {
      ...edge,
      id,
      source,
      target,
      confidence: grouped && edge.confidence !== "observed" ? edge.confidence : edge.confidence,
      explanation: grouped ? `${edge.explanation} Grouped at namespace level.` : edge.explanation
    });
  }

  return {
    ...graph,
    nodes,
    edges: [...edges.values()]
  };
}

function groupBy<T>(items: T[], keyForItem: (item: T) => string) {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    const key = keyForItem(item);
    grouped.set(key, [...(grouped.get(key) ?? []), item]);
  }
  return grouped;
}

function namespaceNodeId(clusterId: string, namespace: string) {
  return `k8s-namespace:${encodeURIComponent(clusterId)}:${encodeURIComponent(namespace)}`;
}

function namespaceForWorkload(node: TopologyNode) {
  return detailValue(node, "Namespace") ?? node.description?.split("/")[0]?.trim() ?? "default";
}

function kindForWorkload(node: TopologyNode) {
  return detailValue(node, "Kind") ?? node.description?.split("/")[1]?.trim() ?? "Workload";
}

function detailValue(node: TopologyNode, label: string) {
  for (const section of node.details) {
    const item = section.items.find((detail) => detail.label === label);
    if (item?.value) return item.value;
  }
  return undefined;
}

function numberDetail(node: TopologyNode, label: string) {
  const value = Number.parseInt(detailValue(node, label) ?? "0", 10);
  return Number.isFinite(value) ? value : 0;
}

function summarizeValues(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) {
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([value, count]) => `${value} ${count}`)
    .join(", ");
}

function summarizeList(values: string[]) {
  const shown = values.slice(0, 8).join(", ");
  const hidden = values.length - 8;
  return hidden > 0 ? `${shown}, +${hidden} more` : shown;
}
