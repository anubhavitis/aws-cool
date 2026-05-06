import ELK, { type ElkNode } from "elkjs/lib/elk.bundled.js";
import type { TopologyEdge, TopologyGraph, TopologyNode } from "./topology";

export type FlowNodeLayout = {
  id: string;
  node: TopologyNode;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type FlowEdgeLayout = {
  id: string;
  source: string;
  target: string;
};

export type FlowLayoutGraph = {
  nodes: FlowNodeLayout[];
  edges: FlowEdgeLayout[];
};

const elk = new ELK();

export async function layoutFlowGraph(graph: TopologyGraph): Promise<FlowLayoutGraph> {
  const renderableEdges = graph.edges.filter((edge) => edge.kind !== "contains");
  const connectedIds = new Set(renderableEdges.flatMap((edge) => [edge.source, edge.target]));
  const topLevelNodes = graph.nodes.filter((node) => shouldRenderStandalone(node, connectedIds)).sort(compareNodesForLayout);
  const dimensions = new Map(topLevelNodes.map((node) => [node.id, sizeForNode(node)]));
  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const displayEdges = renderableEdges
    .map((edge) => orientEdgeLeftToRight(edge, nodesById))
    .filter((edge) => dimensions.has(edge.source) && dimensions.has(edge.target));
  const layoutEdges = displayEdges.length ? displayEdges : semanticGuideEdges(topLevelNodes);

  const elkGraph: ElkNode = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.spacing.nodeNode": "42",
      "elk.layered.spacing.nodeNodeBetweenLayers": "96",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      "elk.layered.nodePlacement.bk.fixedAlignment": "BALANCED",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.edgeRouting": "ORTHOGONAL"
    },
    children: topLevelNodes.map((node) => {
      const size = dimensions.get(node.id)!;
      return {
        id: node.id,
        width: size.width,
        height: size.height
      };
    }),
    edges: layoutEdges
      .map((edge) => ({
        id: edge.id,
        sources: [edge.source],
        targets: [edge.target]
      }))
  };

  const laidOut = await elk.layout(elkGraph);
  const fallback = fallbackLayout(topLevelNodes);
  const byId = new Map(topLevelNodes.map((node) => [node.id, node]));

  return {
    nodes:
      laidOut.children?.map((node) => {
        const topologyNode = byId.get(node.id)!;
        const fallbackPosition = fallback.get(node.id)!;
        return {
          id: node.id,
          node: topologyNode,
          x: node.x ?? fallbackPosition.x,
          y: node.y ?? fallbackPosition.y,
          width: node.width ?? fallbackPosition.width,
          height: node.height ?? fallbackPosition.height
        };
      }) ?? [...fallback.values()],
    edges: layoutEdges.map((edge) => ({ id: edge.id, source: edge.source, target: edge.target }))
  };
}

function orientEdgeLeftToRight(edge: TopologyEdge, nodesById: Map<string, TopologyNode>): FlowEdgeLayout {
  const sourceRank = rankForNode(nodesById.get(edge.source));
  const targetRank = rankForNode(nodesById.get(edge.target));
  if (sourceRank > targetRank) {
    return { id: edge.id, source: edge.target, target: edge.source };
  }
  return { id: edge.id, source: edge.source, target: edge.target };
}

function rankForNode(node: TopologyNode | undefined) {
  if (!node) return 2;
  if (node.type === "external" || node.layer === "external") return 0;
  if (node.type === "vpc") return 1;
  if (node.type === "eks-cluster") return 4;
  if (node.type === "eks-nodegroup") return 5;
  if (node.type === "k8s-namespace") return 5;
  if (node.type === "k8s-workload") return 5;
  if (node.type === "k8s-node") return 6;
  if (node.layer === "network") return 2;
  if (node.layer === "security") return 3;
  if (node.layer === "app") return 4;
  return 2;
}

function semanticGuideEdges(nodes: TopologyNode[]): FlowEdgeLayout[] {
  const edges: FlowEdgeLayout[] = [];
  const externalNodes = nodes.filter((node) => node.type === "external");
  const vpcs = nodes.filter((node) => node.type === "vpc");
  const apps = nodes.filter((node) => node.layer === "app");

  for (const vpc of vpcs) {
    for (const external of externalNodes) {
      edges.push({
        id: `semantic:${external.id}:${vpc.id}`,
        source: external.id,
        target: vpc.id
      });
    }
    for (const app of apps.filter((node) => node.parentId === vpc.id)) {
      edges.push({
        id: `semantic:${vpc.id}:${app.id}`,
        source: vpc.id,
        target: app.id
      });
    }
  }

  return edges;
}

function shouldRenderStandalone(node: TopologyNode, connectedIds: Set<string>) {
  if (node.type === "availability-zone") return false;
  if (node.type === "route-table" && !connectedIds.has(node.id)) return false;
  return true;
}

function sizeForNode(node: TopologyNode) {
  if (node.type === "vpc") return { width: 260, height: 84 };
  if (node.type === "subnet") return { width: 248, height: 66 };
  if (node.type === "eks-cluster") return { width: 250, height: 66 };
  if (node.type === "eks-nodegroup") return { width: 300, height: 62 };
  if (node.type === "k8s-namespace") return { width: 300, height: 66 };
  if (node.type === "k8s-workload") return { width: 300, height: 62 };
  if (node.type === "k8s-node") return { width: 300, height: 62 };
  if (node.type === "external") return { width: 220, height: 66 };
  if (node.type === "network-interface-group") return { width: 190, height: 58 };
  return { width: 220, height: 62 };
}

function compareNodesForLayout(a: TopologyNode, b: TopologyNode) {
  const rankDelta = rankForNode(a) - rankForNode(b);
  if (rankDelta !== 0) return rankDelta;
  const parentDelta = (a.parentId ?? "").localeCompare(b.parentId ?? "");
  if (parentDelta !== 0) return parentDelta;
  const typeDelta = a.type.localeCompare(b.type);
  if (typeDelta !== 0) return typeDelta;
  return a.label.localeCompare(b.label);
}

function fallbackLayout(nodes: TopologyNode[]) {
  const fallback = new Map<string, FlowNodeLayout>();
  nodes.forEach((node, index) => {
    const size = sizeForNode(node);
    fallback.set(node.id, {
      id: node.id,
      node,
      x: 120 + (index % 4) * 300,
      y: 120 + Math.floor(index / 4) * 150,
      width: size.width,
      height: size.height
    });
  });
  return fallback;
}
