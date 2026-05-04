import type { TopologyGraph, TopologyNode } from "./topology";

const groupTypes = new Set(["vpc", "availability-zone", "subnet"]);

export function layoutTopology(graph: TopologyGraph): TopologyGraph {
  const nodes = graph.nodes.map((node) => ({ ...node }));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const vpcs = nodes.filter((node) => node.type === "vpc");

  if (vpcs.length === 0) {
    layoutLoose(nodes);
    return { ...graph, nodes };
  }

  vpcs.forEach((vpc, index) => layoutVpc(vpc, index, nodes, byId));
  layoutExternal(nodes);
  layoutUngrouped(nodes);

  return { ...graph, nodes };
}

function layoutVpc(vpc: TopologyNode, index: number, nodes: TopologyNode[], byId: Map<string, TopologyNode>) {
  const azs = nodes.filter((node) => node.type === "availability-zone" && node.parentId === vpc.id);
  const maxSubnetsInAz = Math.max(1, ...azs.map((az) => nodes.filter((node) => node.type === "subnet" && node.parentId === az.id).length));
  const compact = azs.length === 0;
  const vpcWidth = compact ? 680 : Math.max(1180, azs.length * 330 + 360);
  const vpcHeight = compact ? 300 : Math.max(540, maxSubnetsInAz * 210 + 230);

  vpc.position = {
    x: 320,
    y: 150 + index * (vpcHeight + 150),
    width: vpcWidth,
    height: vpcHeight
  };

  const appNodes = nodes.filter((node) => node.parentId === vpc.id && node.layer === "app");
  appNodes.forEach((node, appIndex) => {
    node.position = {
      x: vpc.position!.x + 32 + appIndex * 240,
      y: vpc.position!.y + (compact ? 110 : 64),
      width: 210,
      height: 78
    };
  });

  azs.forEach((az, azIndex) => {
    const laneWidth = Math.max(300, Math.floor((vpcWidth - 360) / Math.max(1, azs.length)));
    az.position = {
      x: vpc.position!.x + 32 + azIndex * laneWidth,
      y: vpc.position!.y + 170,
      width: laneWidth - 24,
      height: vpcHeight - 210
    };

    const subnets = nodes.filter((node) => node.type === "subnet" && node.parentId === az.id);
    subnets.forEach((subnet, subnetIndex) => {
      subnet.position = {
        x: az.position!.x + 18,
        y: az.position!.y + 58 + subnetIndex * 190,
        width: az.position!.width - 36,
        height: 148
      };
      layoutSubnetChildren(subnet, nodes);
    });
  });

  const networkNodes = nodes.filter((node) => node.parentId === vpc.id && node.layer !== "app" && !groupTypes.has(node.type));
  networkNodes.forEach((node, networkIndex) => {
    node.position = {
      x: vpc.position!.x + vpc.position!.width - 278,
      y: vpc.position!.y + 72 + networkIndex * 88,
      width: 220,
      height: 70
    };
  });

  const childOfApp = nodes.filter((node) => node.parentId && byId.get(node.parentId)?.layer === "app");
  childOfApp.forEach((node, childIndex) => {
    const parent = byId.get(node.parentId ?? "");
    if (!parent?.position) return;
    node.position = {
      x: parent.position.x,
      y: parent.position.y + parent.position.height + 14 + childIndex * 84,
      width: 210,
      height: 70
    };
  });
}

function layoutSubnetChildren(subnet: TopologyNode, nodes: TopologyNode[]) {
  const children = nodes.filter((node) => node.parentId === subnet.id && !groupTypes.has(node.type));
  children.forEach((node, childIndex) => {
    node.position = {
      x: subnet.position!.x + 16 + (childIndex % 2) * 126,
      y: subnet.position!.y + 54 + Math.floor(childIndex / 2) * 68,
      width: 116,
      height: 52
    };
  });
}

function layoutExternal(nodes: TopologyNode[]) {
  const external = nodes.filter((node) => node.layer === "external" && !node.position);
  external.forEach((node, index) => {
    node.position = {
      x: 70,
      y: 180 + index * 120,
      width: 190,
      height: 76
    };
  });
}

function layoutUngrouped(nodes: TopologyNode[]) {
  const ungrouped = nodes.filter((node) => !node.position);
  ungrouped.forEach((node, index) => {
    node.position = {
      x: 70 + (index % 3) * 230,
      y: 460 + Math.floor(index / 3) * 100,
      width: 200,
      height: 72
    };
  });
}

function layoutLoose(nodes: TopologyNode[]) {
  nodes.forEach((node, index) => {
    node.position = {
      x: 80 + (index % 4) * 250,
      y: 160 + Math.floor(index / 4) * 130,
      width: 210,
      height: 82
    };
  });
}
