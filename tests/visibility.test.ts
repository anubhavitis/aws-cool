import { describe, expect, it } from "vitest";
import { defaultVisibility, filterTopologyGraph, filterTopologyToVpc } from "../src/domain/visibility";
import type { TopologyGraph } from "../src/domain/topology";

describe("filterTopologyGraph", () => {
  it("keeps overview nodes and hides lower-level network details by default", () => {
    const filtered = filterTopologyGraph(sampleGraph(), defaultVisibility);

    expect(filtered.nodes.map((node) => node.id)).toEqual(["internet", "vpc-1", "eks-1"]);
    expect(filtered.edges).toEqual([
      expect.objectContaining({
        id: "summary:app:vpc-1:eks-1:cluster subnet",
        source: "vpc-1",
        target: "eks-1"
      }),
      expect.objectContaining({
        id: "summary:route:internet:vpc-1:public egress",
        source: "internet",
        target: "vpc-1"
      })
    ]);
  });

  it("can reveal subnet-level app edges when lower-level layers are enabled", () => {
    const filtered = filterTopologyGraph(sampleGraph(), {
      ...defaultVisibility,
      subnets: true,
      appEdges: true
    });

    expect(filtered.nodes.map((node) => node.id)).toContain("az-1");
    expect(filtered.nodes.map((node) => node.id)).toContain("subnet-1");
    expect(filtered.edges).toEqual(expect.arrayContaining([
      expect.objectContaining({
        id: "eks-subnet",
        source: "eks-1",
        target: "subnet-1"
      })
    ]));
  });
});

describe("filterTopologyToVpc", () => {
  it("keeps one selected VPC plus external context", () => {
    const graph = sampleGraph();
    graph.nodes.push(node("vpc-2", "vpc"), node("eks-2", "eks-cluster", "vpc-2"));

    const filtered = filterTopologyToVpc(graph, "vpc-1");

    expect(filtered.nodes.map((node) => node.id)).toEqual(
      expect.arrayContaining(["internet", "vpc-1", "az-1", "subnet-1", "igw-1", "eks-1"])
    );
    expect(filtered.nodes.map((node) => node.id)).not.toContain("vpc-2");
    expect(filtered.nodes.map((node) => node.id)).not.toContain("eks-2");
  });
});

function sampleGraph(): TopologyGraph {
  return {
    profile: "default",
    region: "eu-west-1",
    fetchedAt: "now",
    warnings: [],
    nodes: [
      node("internet", "external"),
      node("vpc-1", "vpc"),
      node("az-1", "availability-zone", "vpc-1"),
      node("subnet-1", "subnet", "az-1"),
      node("igw-1", "internet-gateway", "vpc-1"),
      node("eks-1", "eks-cluster", "vpc-1")
    ],
    edges: [
      {
        id: "eks-subnet",
        source: "eks-1",
        target: "subnet-1",
        label: "cluster subnet",
        kind: "app",
        confidence: "observed",
        direction: "source-to-target",
        explanation: "EKS uses the subnet."
      },
      {
        id: "subnet-igw",
        source: "subnet-1",
        target: "igw-1",
        label: "default route",
        kind: "route",
        confidence: "inferred",
        direction: "source-to-target",
        explanation: "Subnet routes to IGW."
      },
      {
        id: "igw-internet",
        source: "igw-1",
        target: "internet",
        label: "public egress",
        kind: "route",
        confidence: "observed",
        direction: "bidirectional",
        explanation: "IGW reaches the internet."
      }
    ]
  };
}

function node(id: string, type: TopologyGraph["nodes"][number]["type"], parentId?: string): TopologyGraph["nodes"][number] {
  return {
    id,
    type,
    parentId,
    layer: type === "eks-cluster" ? "app" : "network",
    label: id,
    badges: [],
    details: []
  };
}
