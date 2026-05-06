import type { ResourceType, TopologyEdge, TopologyGraph, TopologyNode } from "./topology";

export type VisibilityKey =
  | "zones"
  | "subnets"
  | "gateways"
  | "routeTables"
  | "interfaces"
  | "workloads"
  | "security"
  | "routeEdges"
  | "appEdges"
  | "attachmentEdges";

export type VisibilityState = Record<VisibilityKey, boolean>;

export const defaultVisibility: VisibilityState = {
  zones: false,
  subnets: false,
  gateways: false,
  routeTables: false,
  interfaces: false,
  workloads: true,
  security: false,
  routeEdges: true,
  appEdges: true,
  attachmentEdges: true
};

const alwaysVisibleTypes = new Set<ResourceType>(["external", "vpc", "eks-cluster"]);
const gatewayTypes = new Set<ResourceType>(["internet-gateway", "nat-gateway", "vpn-gateway", "customer-gateway", "vpn-connection"]);

export function filterTopologyGraph(graph: TopologyGraph, visibility: VisibilityState): TopologyGraph {
  const visibleNodeIds = new Set(
    graph.nodes.filter((node) => isNodeVisible(node, visibility)).map((node) => node.id)
  );
  const nodes = graph.nodes.filter((node) => visibleNodeIds.has(node.id));
  const directEdges = graph.edges.filter((edge) => isEdgeVisible(edge, visibleNodeIds, visibility));

  return {
    ...graph,
    nodes,
    edges: [...directEdges, ...summarizeHiddenEdges(graph, visibleNodeIds, visibility)]
  };
}

export function filterTopologyToVpc(graph: TopologyGraph, vpcId: string | null): TopologyGraph {
  if (!vpcId) return graph;

  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const visibleNodeIds = new Set(
    graph.nodes.filter((node) => node.type === "external" || node.layer === "external" || belongsToVpc(node, vpcId, nodesById)).map((node) => node.id)
  );

  let changed = true;
  while (changed) {
    changed = false;
    for (const edge of graph.edges) {
      const source = nodesById.get(edge.source);
      const target = nodesById.get(edge.target);
      if (!source || !target) continue;

      if (visibleNodeIds.has(edge.source) && source.layer !== "external" && isVpcAdjacent(target) && !visibleNodeIds.has(edge.target)) {
        visibleNodeIds.add(edge.target);
        changed = true;
      }

      if (visibleNodeIds.has(edge.target) && target.layer !== "external" && isVpcAdjacent(source) && !visibleNodeIds.has(edge.source)) {
        visibleNodeIds.add(edge.source);
        changed = true;
      }
    }
  }

  return {
    ...graph,
    nodes: graph.nodes.filter((node) => visibleNodeIds.has(node.id)),
    edges: graph.edges.filter((edge) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target))
  };
}

export function filterTopologyToEks(graph: TopologyGraph, eksId: string | null): TopologyGraph {
  if (!eksId) return graph;

  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const selected = nodesById.get(eksId);
  if (selected?.type !== "eks-cluster") return graph;

  const visibleNodeIds = new Set(
    graph.nodes
      .filter((node) => node.layer !== "app" || node.id === eksId || belongsToEks(node, eksId, nodesById))
      .map((node) => node.id)
  );

  return {
    ...graph,
    nodes: graph.nodes.filter((node) => visibleNodeIds.has(node.id)),
    edges: graph.edges.filter((edge) => visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target))
  };
}

export function isNodeVisible(node: TopologyNode, visibility: VisibilityState) {
  if (alwaysVisibleTypes.has(node.type)) return true;
  if (node.type === "availability-zone") return visibility.zones || visibility.subnets;
  if (node.type === "subnet") return visibility.subnets;
  if (gatewayTypes.has(node.type)) return visibility.gateways;
  if (node.type === "route-table") return visibility.routeTables;
  if (node.type === "network-interface-group") return visibility.interfaces;
  if (node.type === "security-group-set") return visibility.security;
  if (node.type === "eks-nodegroup") return visibility.interfaces;
  if (node.type === "k8s-namespace") return visibility.workloads;
  if (node.type === "k8s-node") return visibility.interfaces;
  if (node.type === "k8s-workload") return visibility.workloads;
  return true;
}

function isEdgeVisible(edge: TopologyEdge, visibleNodeIds: Set<string>, visibility: VisibilityState) {
  if (!visibleNodeIds.has(edge.source) || !visibleNodeIds.has(edge.target)) return false;
  return isEdgeKindVisible(edge, visibility);
}

function isEdgeKindVisible(edge: TopologyEdge, visibility: VisibilityState) {
  if (edge.kind === "contains") return true;
  if (edge.kind === "route") return visibility.routeEdges;
  if (edge.kind === "app") return visibility.appEdges;
  if (edge.kind === "attachment") return visibility.attachmentEdges;
  if (edge.kind === "security") return visibility.security;
  return true;
}

function summarizeHiddenEdges(graph: TopologyGraph, visibleNodeIds: Set<string>, visibility: VisibilityState) {
  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const summaries = new Map<string, TopologyEdge>();

  for (const edge of graph.edges) {
    if (edge.kind === "contains" || !isEdgeKindVisible(edge, visibility)) continue;
    if (visibleNodeIds.has(edge.source) && visibleNodeIds.has(edge.target)) continue;

    const source = visibleEndpoint(edge.source, nodesById, visibleNodeIds);
    const target = visibleEndpoint(edge.target, nodesById, visibleNodeIds);
    if (!source || !target || source === target) continue;
    if (edge.label === "scheduled on" && (!visibleNodeIds.has(edge.source) || !visibleNodeIds.has(edge.target))) continue;

    const oriented = orientLeftToRight(source, target, nodesById);
    const id = `summary:${edge.kind}:${oriented.source}:${oriented.target}:${edge.label}`;
    if (summaries.has(id)) continue;

    summaries.set(id, {
      ...edge,
      id,
      source: oriented.source,
      target: oriented.target,
      confidence: edge.confidence === "observed" ? "observed" : "inferred",
      explanation: `${edge.explanation} Summarized to the visible overview nodes.`
    });
  }

  return [...summaries.values()];
}

function visibleEndpoint(id: string, nodesById: Map<string, TopologyNode>, visibleNodeIds: Set<string>) {
  if (visibleNodeIds.has(id)) return id;

  let node = nodesById.get(id);
  if (node?.layer === "external" && node.type !== "external" && visibleNodeIds.has("external:on-prem")) {
    return "external:on-prem";
  }

  while (node?.parentId) {
    if (visibleNodeIds.has(node.parentId)) return node.parentId;
    node = nodesById.get(node.parentId);
  }

  return undefined;
}

function orientLeftToRight(source: string, target: string, nodesById: Map<string, TopologyNode>) {
  const sourceRank = rankForNode(nodesById.get(source));
  const targetRank = rankForNode(nodesById.get(target));
  if (sourceRank > targetRank) {
    return { source: target, target: source };
  }
  return { source, target };
}

function rankForNode(node: TopologyNode | undefined) {
  if (!node) return 2;
  if (node.type === "external" || node.layer === "external") return 0;
  if (node.type === "vpc") return 1;
  if (node.layer === "network") return 2;
  if (node.layer === "security") return 3;
  if (node.layer === "app") return 4;
  return 2;
}

function belongsToVpc(node: TopologyNode, vpcId: string, nodesById: Map<string, TopologyNode>) {
  if (node.id === vpcId || node.parentId === vpcId) return true;
  let parentId = node.parentId;

  while (parentId) {
    if (parentId === vpcId) return true;
    parentId = nodesById.get(parentId)?.parentId;
  }

  return false;
}

function belongsToEks(node: TopologyNode, eksId: string, nodesById: Map<string, TopologyNode>) {
  let parentId = node.parentId;

  while (parentId) {
    if (parentId === eksId) return true;
    parentId = nodesById.get(parentId)?.parentId;
  }

  return false;
}

function isVpcAdjacent(node: TopologyNode) {
  return node.layer === "external" || gatewayTypes.has(node.type);
}
