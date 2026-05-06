import { describe, expect, it } from "vitest";
import { groupTopologyGraph } from "../src/domain/grouping";
import type { TopologyGraph } from "../src/domain/topology";

describe("groupTopologyGraph", () => {
  it("groups large EKS workload sets by namespace", () => {
    const grouped = groupTopologyGraph(sampleGraph(), { mode: "grouped", workloadThreshold: 3 });

    expect(grouped.nodes.filter((node) => node.type === "k8s-workload")).toHaveLength(0);
    expect(grouped.nodes.filter((node) => node.type === "k8s-namespace").map((node) => node.label)).toEqual(["payments", "platform"]);
    expect(grouped.nodes.find((node) => node.id === "k8s-namespace:eks%3Aplatform:payments")).toMatchObject({
      description: "4 workloads / 10 pods",
      badges: ["namespace", "4 workloads", "10 pods"]
    });
    expect(grouped.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: "group:namespace:eks:platform:k8s-namespace:eks%3Aplatform:payments",
          source: "eks:platform",
          target: "k8s-namespace:eks%3Aplatform:payments",
          label: "namespace"
        })
      ])
    );
  });

  it("keeps individual workloads in expanded mode", () => {
    const grouped = groupTopologyGraph(sampleGraph(), { mode: "expanded", workloadThreshold: 3 });

    expect(grouped.nodes.filter((node) => node.type === "k8s-workload")).toHaveLength(6);
    expect(grouped.nodes.filter((node) => node.type === "k8s-namespace")).toHaveLength(0);
  });
});

function sampleGraph(): TopologyGraph {
  const workloads = [
    workload("payments", "Deployment", "api", 3),
    workload("payments", "Deployment", "worker", 2),
    workload("payments", "CronJob", "settlement", 1),
    workload("payments", "StatefulSet", "ledger", 4),
    workload("platform", "Deployment", "controller", 2),
    workload("platform", "DaemonSet", "agent", 2)
  ];

  return {
    profile: "default",
    region: "eu-west-1",
    fetchedAt: "now",
    warnings: [],
    nodes: [node("eks:platform", "eks-cluster"), ...workloads],
    edges: workloads.map((node) => ({
      id: `edge:${node.id}`,
      source: "eks:platform",
      target: node.id,
      label: "runs workload",
      kind: "app",
      confidence: "observed",
      direction: "source-to-target",
      explanation: "EKS runs the workload."
    }))
  };
}

function node(id: string, type: TopologyGraph["nodes"][number]["type"]): TopologyGraph["nodes"][number] {
  return {
    id,
    type,
    layer: "app",
    label: id,
    badges: [],
    details: []
  };
}

function workload(namespace: string, kind: string, name: string, pods: number): TopologyGraph["nodes"][number] {
  return {
    id: `workload:${namespace}:${kind}:${name}`,
    type: "k8s-workload",
    layer: "app",
    label: name,
    description: `${namespace} / ${kind}`,
    parentId: "eks:platform",
    badges: [kind.toLowerCase(), namespace],
    details: [
      {
        title: "Kubernetes workload",
        items: [
          { label: "Cluster", value: "platform" },
          { label: "Namespace", value: namespace },
          { label: "Kind", value: kind },
          { label: "Pods", value: String(pods) }
        ]
      }
    ]
  };
}
