import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ResourceDetails } from "../src/components/ResourceDetails";
import type { TopologyGraph } from "../src/domain/topology";

describe("ResourceDetails", () => {
  it("renders nothing when there is no active selection", () => {
    const { container } = render(<ResourceDetails graph={sampleGraph()} selectedId={null} onClose={() => undefined} />);

    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText("No selection")).not.toBeInTheDocument();
  });

  it("shows a close action for active resource data", () => {
    render(<ResourceDetails graph={sampleGraph()} selectedId="vpc-1" onClose={() => undefined} />);

    expect(screen.getByRole("button", { name: "Close details" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "main-vpc" })).toBeInTheDocument();
  });
});

function sampleGraph(): TopologyGraph {
  return {
    profile: "default",
    region: "eu-west-1",
    fetchedAt: "now",
    edges: [],
    warnings: [],
    nodes: [
      {
        id: "vpc-1",
        type: "vpc",
        layer: "network",
        label: "main-vpc",
        badges: ["vpc"],
        details: [
          {
            title: "VPC",
            items: [{ label: "CIDR", value: "10.0.0.0/16" }]
          }
        ]
      }
    ]
  };
}

