import { describe, expect, it } from "vitest";
import { layoutFlowGraph } from "../src/domain/flowLayout";
import type { TopologyGraph } from "../src/domain/topology";

describe("layoutFlowGraph", () => {
  it("assigns ELK positions to renderable topology nodes", async () => {
    const graph = await layoutFlowGraph({
      profile: "dev",
      region: "eu-west-1",
      fetchedAt: "now",
      warnings: [],
      edges: [
        {
          id: "eks-subnet",
          source: "eks:platform",
          target: "subnet-1",
          label: "runs in",
          kind: "app",
          confidence: "observed",
          direction: "source-to-target",
          explanation: "EKS uses the subnet."
        }
      ],
      nodes: [
        node("vpc-1", "vpc"),
        node("az:vpc-1:eu-west-1a", "availability-zone", "vpc-1"),
        node("subnet-1", "subnet", "az:vpc-1:eu-west-1a"),
        node("eks:platform", "eks-cluster", "vpc-1")
      ]
    });

    expect(graph.nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y))).toBe(true);
    expect(graph.nodes.map((node) => node.id)).not.toContain("az:vpc-1:eu-west-1a");
    expect(graph.edges).toEqual([expect.objectContaining({ id: "eks-subnet" })]);
  });

  it("keeps overview columns flowing left to right", async () => {
    const graph = await layoutFlowGraph({
      profile: "dev",
      region: "eu-west-1",
      fetchedAt: "now",
      warnings: [],
      edges: [
        {
          id: "internet-vpc",
          source: "internet",
          target: "vpc-1",
          label: "internet path",
          kind: "route",
          confidence: "observed",
          direction: "bidirectional",
          explanation: "Internet reaches the VPC."
        },
        {
          id: "vpc-eks",
          source: "vpc-1",
          target: "eks:platform",
          label: "app path",
          kind: "app",
          confidence: "observed",
          direction: "source-to-target",
          explanation: "VPC hosts EKS."
        }
      ],
      nodes: [
        node("internet", "external"),
        node("vpc-1", "vpc"),
        node("eks:platform", "eks-cluster", "vpc-1")
      ]
    });

    const byId = new Map(graph.nodes.map((node) => [node.id, node]));

    expect(byId.get("internet")!.x).toBeLessThan(byId.get("vpc-1")!.x);
    expect(byId.get("vpc-1")!.x).toBeLessThan(byId.get("eks:platform")!.x);
  });

  it("adds semantic overview guide edges when explicit lines are absent", async () => {
    const graph = await layoutFlowGraph({
      profile: "dev",
      region: "eu-west-1",
      fetchedAt: "now",
      warnings: [],
      edges: [],
      nodes: [
        node("internet", "external"),
        node("vpc-1", "vpc"),
        node("eks:platform", "eks-cluster", "vpc-1")
      ]
    });

    expect(graph.edges).toEqual([
      expect.objectContaining({ id: "semantic:internet:vpc-1", source: "internet", target: "vpc-1" }),
      expect.objectContaining({ id: "semantic:vpc-1:eks:platform", source: "vpc-1", target: "eks:platform" })
    ]);
  });

  it("lays out Kubernetes app trees as left-to-right resource columns", async () => {
    const graph = await layoutFlowGraph({
      profile: "dev",
      region: "eu-west-1",
      fetchedAt: "now",
      warnings: [],
      edges: [
        edge("cluster-workload", "eks:platform", "workload:api"),
        edge("workload-node", "workload:api", "k8s-node:worker-a")
      ],
      nodes: [
        node("eks:platform", "eks-cluster"),
        node("workload:api", "k8s-workload", "eks:platform"),
        node("k8s-node:worker-a", "k8s-node", "eks:platform")
      ]
    });

    const byId = new Map(graph.nodes.map((node) => [node.id, node]));

    expect(byId.get("eks:platform")!.x).toBeLessThan(byId.get("workload:api")!.x);
    expect(byId.get("workload:api")!.x).toBeLessThan(byId.get("k8s-node:worker-a")!.x);
    expect(byId.get("workload:api")!.height).toBeLessThan(80);
  });
});

function node(id: string, type: TopologyGraph["nodes"][number]["type"], parentId?: string): TopologyGraph["nodes"][number] {
  return {
    id,
    type,
    parentId,
    layer: type === "eks-cluster" || type.startsWith("k8s-") ? "app" : "network",
    label: id,
    badges: [],
    details: []
  };
}

function edge(id: string, source: string, target: string): TopologyGraph["edges"][number] {
  return {
    id,
    source,
    target,
    label: "runs",
    kind: "app",
    confidence: "observed",
    direction: "source-to-target",
    explanation: "App relationship."
  };
}
