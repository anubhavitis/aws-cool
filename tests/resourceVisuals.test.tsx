import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { VisibilityPanel } from "../src/components/VisibilityPanel";
import { resourceVisuals } from "../src/components/resourceVisuals";
import type { ResourceType } from "../src/domain/topology";
import { defaultVisibility } from "../src/domain/visibility";

const resourceTypes: ResourceType[] = [
  "external",
  "vpc",
  "availability-zone",
  "subnet",
  "route-table",
  "internet-gateway",
  "nat-gateway",
  "vpn-gateway",
  "customer-gateway",
  "vpn-connection",
  "eks-cluster",
  "eks-nodegroup",
  "k8s-namespace",
  "k8s-node",
  "k8s-workload",
  "network-interface-group",
  "security-group-set"
];

describe("resource visuals", () => {
  it("defines a symbol and color for every resource type", () => {
    expect(Object.keys(resourceVisuals).sort()).toEqual([...resourceTypes].sort());

    for (const type of resourceTypes) {
      expect(resourceVisuals[type].color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(resourceVisuals[type].Icon).toBeTypeOf("object");
    }
  });

  it("uses the same resource visuals in the visibility panel legend", () => {
    render(
      <VisibilityPanel
        graph={null}
        visibility={defaultVisibility}
        groupingMode="grouped"
        onChange={() => undefined}
        onGroupingModeChange={() => undefined}
      />
    );

    const subnetSymbol = screen.getByTestId("resource-symbol-subnets");
    expect(subnetSymbol).toHaveAttribute("data-resource-type", "subnet");
    expect(subnetSymbol).toHaveStyle({ "--resource-color": resourceVisuals.subnet.color });

    const workloadSymbol = screen.getByTestId("resource-symbol-workloads");
    expect(workloadSymbol).toHaveAttribute("data-resource-type", "k8s-workload");
    expect(workloadSymbol).toHaveStyle({ "--resource-color": resourceVisuals["k8s-workload"].color });
  });
});
